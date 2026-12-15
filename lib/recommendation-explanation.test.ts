import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { RecommendationRankingEvidence } from "./recommendation-ranking-evidence.ts";
import {
  buildRecommendationExplanation,
  type RecommendationExplanationPolicy,
} from "./recommendation-explanation.ts";
import type {
  FeatureMatchSummary,
  PreferenceMatch,
  TasteClusterMatch,
} from "./preference-matching.ts";

const candidateId = createCanonicalAnimeId("explainitem01");
const generatedAt = "2026-12-15T12:00:00.000Z";

function feature(
  name: "romance" | "action-intensity",
  overrides: Partial<FeatureMatchSummary> = {},
): FeatureMatchSummary {
  return {
    feature: name,
    direction: "prefer",
    fit: 0.9,
    preferenceWeight: 0.8,
    candidateConfidence: 0.9,
    candidateCoverage: 0.85,
    disagreement: 0.1,
    candidateSourceRefs: [`human-review:${name}`],
    preferenceSourceEventIds: [`like-event:${name}`],
    ...overrides,
  };
}

function match(
  features: readonly FeatureMatchSummary[] = [],
  overrides: Partial<PreferenceMatch> = {},
): PreferenceMatch {
  return {
    fit: features.length ? 0.9 : null,
    evidenceCoverage: features.length ? 0.8 : 0,
    candidateEvidenceConfidence: features.length ? 0.9 : null,
    preferenceEvidenceConfidence: features.length ? 0.85 : null,
    sourceDisagreement: features.length ? 0.1 : null,
    matchedFeatureCount: features.length,
    expectedFeatureCount: features.length,
    features,
    ...overrides,
  };
}

function cluster(): TasteClusterMatch {
  return {
    ...match([feature("romance", {
      preferenceSourceEventIds: ["cluster-like-1", "cluster-like-2"],
    })]),
    clusterId: "cluster-romance",
    clusterLabel: "Romance chemistry",
    supportingItemCount: 2,
    cohesion: 0.8,
  };
}

function evidence(overrides: Partial<RecommendationRankingEvidence> = {}): RecommendationRankingEvidence {
  const stable = match([feature("action-intensity")]);
  const empty = match();
  return {
    schemaVersion: 1,
    task: "for_you",
    candidateId,
    generatedAt,
    preference: {
      clusters: [cluster()],
      stable,
      recent: empty,
      session: empty,
      abstained: false,
    },
    explicitIntent: [{
      feature: "romance",
      direction: "prefer",
      importance: "strong",
      fit: 0.95,
      candidateConfidence: 0.95,
      candidateCoverage: 0.9,
      disagreement: 0.05,
      sourceRefs: ["review:romance"],
    }],
    diagnostics: {
      explicitTargetCount: 1,
      matchedExplicitTargetCount: 1,
      unknownExplicitTargetCount: 0,
      candidateFeatureCount: 2,
    },
    ...overrides,
  };
}

function policy(
  overrides: Partial<RecommendationExplanationPolicy> = {},
): RecommendationExplanationPolicy {
  return {
    policyVersion: "explanation-v1",
    minimumFit: 0.75,
    minimumCandidateConfidence: 0.7,
    minimumCandidateCoverage: 0.6,
    minimumPreferenceCoverage: 0.5,
    horizons: ["stable", "recent", "session"],
    includeClusters: true,
    includeExplicitIntent: true,
    maxReasons: 5,
    ...overrides,
  };
}

describe("recommendation explanation contract", () => {
  it("returns structured reasons with candidate and preference provenance", () => {
    const result = buildRecommendationExplanation({
      evidence: evidence(),
      policy: policy(),
    });
    assert.equal(result.reasons.length, 3);
    assert.deepEqual(result.reasons.map(reason => reason.code), [
      "explicit-intent-fit", "taste-cluster-fit", "preference-feature-fit",
    ]);
    assert.deepEqual(result.reasons[0]?.candidateSourceRefs, ["review:romance"]);
    assert.deepEqual(result.reasons[1]?.preferenceSourceEventIds, [
      "cluster-like-1", "cluster-like-2",
    ]);
    assert.equal(result.reasons[1]?.clusterId, "cluster-romance");
    assert.equal(result.reasons[2]?.horizon, "stable");
  });

  it("preserves unknown explicit intent as an unknown, never as a match", () => {
    const result = buildRecommendationExplanation({
      evidence: evidence({
        explicitIntent: [{
          feature: "romance",
          direction: "prefer",
          importance: "strong",
          fit: null,
          candidateConfidence: null,
          candidateCoverage: 0,
          disagreement: null,
          sourceRefs: [],
        }],
      }),
      policy: policy(),
    });
    assert.equal(result.reasons.length, 2);
    assert.deepEqual(result.unknowns, [{
      code: "explicit-intent-unknown",
      feature: "romance",
      direction: "prefer",
      importance: "strong",
      reason: "candidate-evidence-missing",
    }]);
    assert.ok(result.caveats.includes("explicit-intent-evidence-unknown"));
  });

  it("filters reasons below explicit confidence and coverage thresholds", () => {
    const lowConfidence = feature("romance", {
      candidateConfidence: 0.4,
      candidateCoverage: 0.9,
    });
    const lowCoverage = feature("action-intensity", {
      candidateConfidence: 0.9,
      candidateCoverage: 0.2,
    });
    const result = buildRecommendationExplanation({
      evidence: evidence({
        explicitIntent: [],
        preference: {
          clusters: [],
          stable: match([lowConfidence, lowCoverage]),
          recent: match(),
          session: match(),
          abstained: false,
        },
      }),
      policy: policy({ includeClusters: false }),
    });
    assert.equal(result.reasons.length, 0);
    assert.ok(result.caveats.includes("no-supported-reasons"));
  });

  it("honours horizon selection, reason limits and explicit-intent suppression", () => {
    const recent = match([feature("romance")]);
    const result = buildRecommendationExplanation({
      evidence: evidence({
        preference: {
          clusters: [cluster()],
          stable: match([feature("action-intensity")]),
          recent,
          session: match(),
          abstained: false,
        },
        explicitIntent: [{
          feature: "romance",
          direction: "prefer",
          importance: "normal",
          fit: null,
          candidateConfidence: null,
          candidateCoverage: 0,
          disagreement: null,
          sourceRefs: [],
        }],
      }),
      policy: policy({
        horizons: ["recent"],
        includeClusters: false,
        includeExplicitIntent: false,
        maxReasons: 1,
      }),
    });
    assert.equal(result.reasons.length, 1);
    assert.equal(result.reasons[0]?.horizon, "recent");
    assert.equal(result.unknowns.length, 0);
    assert.equal(result.diagnostics.truncatedReasonCount, 0);
  });

  it("reports abstention and low preference coverage without inventing a reason", () => {
    const result = buildRecommendationExplanation({
      evidence: evidence({
        preference: {
          clusters: [],
          stable: match([], { evidenceCoverage: 0.1 }),
          recent: match(),
          session: match(),
          abstained: true,
        },
        explicitIntent: [],
      }),
      policy: policy({ includeClusters: false, includeExplicitIntent: false }),
    });
    assert.ok(result.caveats.includes("preference-match-abstained"));
    assert.ok(result.caveats.includes("stable-preference-coverage-low"));
    assert.ok(result.caveats.includes("no-supported-reasons"));
  });

  it("validates policy thresholds and horizon declarations", () => {
    assert.throws(() => buildRecommendationExplanation({
      evidence: evidence(),
      policy: policy({ minimumFit: 1.5 }),
    }), /minimumFit/);
    assert.throws(() => buildRecommendationExplanation({
      evidence: evidence(),
      policy: policy({ horizons: ["stable", "stable"] }),
    }), /unique supported/);
  });
});
