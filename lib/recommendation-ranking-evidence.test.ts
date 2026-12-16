import assert from "node:assert/strict";
import testCase from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  createInterpretedFeatureEvidence,
  type ItemProfile,
  type RecommendationFeatureTarget,
} from "./domain/recommendation.ts";
import type { PreferenceMatchingResult } from "./preference-matching.ts";
import { buildRecommendationRankingEvidence } from "./recommendation-ranking-evidence.ts";

const candidateId = createCanonicalAnimeId("rankingtest01");
const generatedAt = "2026-12-15T12:00:00.000Z";

function match(): PreferenceMatchingResult {
  const empty = {
    fit: null,
    evidenceCoverage: 0,
    candidateEvidenceConfidence: null,
    preferenceEvidenceConfidence: null,
    sourceDisagreement: null,
    matchedFeatureCount: 0,
    expectedFeatureCount: 0,
    features: [],
  };
  return {
    schemaVersion: 1,
    candidateId,
    clusters: [],
    stable: empty,
    recent: empty,
    session: empty,
    abstained: true,
    diagnostics: {
      candidateFeatureCount: 0,
      comparableCandidateFeatureCount: 0,
      clusterCount: 0,
      matchedClusterCount: 0,
    },
  };
}

function profile(features: ItemProfile["features"]): ItemProfile {
  return {
    schemaVersion: 1,
    canonicalId: candidateId,
    facts: [],
    features,
    relationships: [],
    profileUpdatedAt: generatedAt,
  };
}

const romance = createInterpretedFeatureEvidence({
  feature: "romance",
  dimension: "emotional",
  value: { kind: "scaled", value: 0.9, scale: "0-1" },
  confidence: 0.8,
  coverage: 0.75,
  source: "human-annotation",
  sourceRef: "review:romance-1",
  observedAt: generatedAt,
  ruleVersion: "annotation-v1",
});

testCase("keeps explicit intent separate from stable, recent and session taste", () => {
  const targets: RecommendationFeatureTarget[] = [
    { feature: "romance", direction: "prefer", importance: "strong" },
  ];
  const result = buildRecommendationRankingEvidence({
    task: "tonight",
    candidate: profile([romance]),
    preferenceMatch: match(),
    featureTargets: targets,
    generatedAt,
  });
  assert.ok(Math.abs((result.explicitIntent[0]?.fit ?? 0) - 0.9) < 1e-12);
  assert.ok(Math.abs((result.explicitIntent[0]?.candidateValue ?? 0) - 0.9) < 1e-12);
  assert.equal(result.explicitIntent[0]?.candidateCoverage, 0.75);
  assert.equal(result.preference.stable.fit, null);
  assert.equal(result.preference.abstained, true);
});

testCase("preserves missing candidate evidence as unknown instead of neutral", () => {
  const result = buildRecommendationRankingEvidence({
    task: "mood",
    candidate: profile([]),
    preferenceMatch: match(),
    featureTargets: [
      { feature: "romance", direction: "prefer", importance: "normal" },
    ],
    generatedAt,
  });
  assert.equal(result.explicitIntent[0]?.fit, null);
  assert.equal(result.explicitIntent[0]?.candidateValue, null);
  assert.equal(result.explicitIntent[0]?.candidateConfidence, null);
  assert.equal(result.explicitIntent[0]?.candidateCoverage, 0);
  assert.equal(result.diagnostics.unknownExplicitTargetCount, 1);
});

testCase("avoided features match low candidate intensity, not high intensity", () => {
  const result = buildRecommendationRankingEvidence({
    task: "tonight",
    candidate: profile([createInterpretedFeatureEvidence({
      ...romance,
      feature: "romance",
      value: { kind: "scaled", value: 0.1, scale: "0-1" },
    })]),
    preferenceMatch: match(),
    featureTargets: [
      { feature: "romance", direction: "avoid", importance: "strong" },
    ],
    generatedAt,
  });
  assert.equal(result.explicitIntent[0]?.fit, 0.9);
  assert.ok(Math.abs((result.explicitIntent[0]?.candidateValue ?? 0) - 0.1) < 1e-12);
});

testCase("rejects a preference match for a different canonical candidate", () => {
  assert.throws(() => buildRecommendationRankingEvidence({
    task: "for_you",
    candidate: profile([]),
    preferenceMatch: {
      ...match(),
      candidateId: createCanonicalAnimeId("differentitem1"),
    },
    generatedAt,
  }), /does not match/);
});

testCase("rejects duplicate intent targets and non-canonical timestamps", () => {
  const target: RecommendationFeatureTarget = {
    feature: "romance",
    direction: "prefer",
    importance: "normal",
  };
  assert.throws(() => buildRecommendationRankingEvidence({
    task: "mood",
    candidate: profile([romance]),
    preferenceMatch: match(),
    featureTargets: [target, target],
    generatedAt,
  }), /must be unique/);
  assert.throws(() => buildRecommendationRankingEvidence({
    task: "mood",
    candidate: profile([]),
    preferenceMatch: match(),
    generatedAt: "not-a-time",
  }), /canonical ISO timestamp/);
});
