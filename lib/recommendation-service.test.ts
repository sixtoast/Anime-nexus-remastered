import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { ItemProfile, PreferenceEvidence, RecommendationRequest } from "./domain/recommendation.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";
import { aggregatePreferenceEvidence } from "./recommendation-preferences.ts";
import { buildUserPreferenceProfile } from "./user-preference-profile.ts";
import type { CandidateEligibilityFacts, RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type {
  EligibilityMetadataFreshnessPolicy,
  SourceAttributedEligibilityRecord,
} from "./eligibility-metadata.ts";
import {
  recommendAnime,
  type RecommendationScoringPolicy,
} from "./recommendation-service.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";

const now = "2026-12-15T12:00:00.000Z";
const snapshotId = "catalogue-service-v1";
const eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "service-freshness-v1",
  maxAgeMsByField: {
    format: 30 * 86_400_000, episodes: 30 * 86_400_000,
    episodeDurationMinutes: 30 * 86_400_000, totalRuntimeMinutes: 30 * 86_400_000,
    releaseYear: 365 * 86_400_000,
    releaseStatus: 30 * 86_400_000, audioLanguages: 7 * 86_400_000,
    hasDub: 7 * 86_400_000, contentTags: 30 * 86_400_000,
    availability: 86_400_000,
  },
};
const ids = [1, 2, 3].map(value => createCanonicalAnimeId(`01JSERVICE000${value}`));
const facts: CandidateEligibilityFacts = {
  format: "TV",
  episodes: 12,
  episodeDurationMinutes: 24,
  totalRuntimeMinutes: null,
  releaseYear: 2024,
  audioLanguages: ["English"],
  hasDub: true,
  contentTags: [],
  availability: null,
};
const userState: RecommendationEligibilityUserState = {
  blockedIds: [],
  hiddenIds: [],
  alreadySeenIds: [],
  inProgressIds: [],
  deferred: [],
};

function profile(canonicalId: typeof ids[number], romance: number): ItemProfile {
  return {
    schemaVersion: 1,
    canonicalId,
    facts: [],
    relationships: [],
    profileUpdatedAt: now,
    features: [{
      feature: "romance",
      dimension: "emotional",
      value: { kind: "scaled", value: romance, scale: "0-1" },
      confidence: 0.95,
      coverage: 0.9,
      source: "human-annotation",
      sourceRef: `annotation:${canonicalId}`,
      observedAt: now,
      ruleVersion: "service-test-v1",
    }],
  };
}

function metadata(
  canonicalId: typeof ids[number],
): SourceAttributedEligibilityRecord {
  return {
    schemaVersion: 1,
    canonicalId,
    catalogueSnapshotId: snapshotId,
    capturedAt: now,
    facts,
    provenance: {
      format: {
        source: "anilist",
        sourceField: "Media.format",
        sourceRef: `anilist:${canonicalId}`,
        observedAt: now,
        retrievedAt: now,
        freshness: "current",
      },
    },
  };
}

function request(overrides: Partial<RecommendationRequest> = {}): RecommendationRequest {
  return {
    task: "mood",
    limit: 2,
    requestId: "service-test",
    requestedAt: now,
    featureTargets: [{
      feature: "romance",
      direction: "prefer",
      importance: "strong",
    }],
    hardConstraints: { formats: ["TV"] },
    ...overrides,
  };
}

function policies() {
  const scoringPolicy: RecommendationScoringPolicy = {
    policyVersion: "test-scorer-v1",
    score: ({ evidence }) => evidence.explicitIntent[0]?.fit ?? 0,
  };
  const listPolicy: RecommendationListOptimisationPolicy = {
    policyVersion: "test-list-v1",
    maxItems: 10,
    maxPerFranchise: null,
    diversityWeight: 0,
    minimumRelevance: 0,
    relationshipConfidenceThreshold: 0.8,
    minimumComparableFeatures: 1,
  };
  const explanationPolicy: RecommendationExplanationPolicy = {
    policyVersion: "test-explanation-v1",
    minimumFit: 0.5,
    minimumCandidateConfidence: 0.8,
    minimumCandidateCoverage: 0.8,
    minimumPreferenceCoverage: 0.5,
    horizons: ["stable", "recent", "session"],
    includeClusters: true,
    includeExplicitIntent: true,
    maxReasons: 5,
  };
  return { scoringPolicy, listPolicy, explanationPolicy };
}

function run(input: {
  readonly records?: ReadonlyMap<typeof ids[number], SourceAttributedEligibilityRecord>;
  readonly profiles?: ReadonlyMap<typeof ids[number], ItemProfile>;
  readonly limit?: number;
} = {}) {
  const itemProfiles = [profile(ids[0]!, 0.9), profile(ids[1]!, 0.7), profile(ids[2]!, 0.4)];
  const evidence: PreferenceEvidence[] = [];
  const preferences = buildUserPreferenceProfile({
    evidence,
    itemProfiles: [],
    asOf: now,
  });
  const aggregates = aggregatePreferenceEvidence({ evidence, asOf: now });
  const index = new LocalAnimeIndex(itemProfiles);
  const options = policies();
  return recommendAnime({
    request: request({ limit: input.limit ?? 2 }),
    now,
    index,
    preferences,
    aggregates,
    eligibilityMetadataById: input.records ?? new Map(itemProfiles.map(item => [item.canonicalId, metadata(item.canonicalId)])),
    catalogueSnapshotId: snapshotId,
    eligibilityFreshnessPolicy,
    userState,
    itemProfilesById: input.profiles ?? new Map(itemProfiles.map(item => [item.canonicalId, item])),
    ...options,
  });
}

describe("unified recommendation orchestration service", () => {
  it("runs the shared stages in order and limits the final list to the request", () => {
    const result = run();
    assert.equal(result.schemaVersion, 1);
    assert.equal(result.scoringPolicyVersion, "test-scorer-v1");
    assert.equal(result.diagnostics.retrievedCount, 3);
    assert.equal(result.diagnostics.eligibleCount, 3);
    assert.equal(result.diagnostics.scoredCount, 3);
    assert.equal(result.diagnostics.selectedCount, 2);
    assert.deepEqual(result.list.selected.map(item => item.relevanceScore), [0.9, 0.7]);
    assert.equal(result.assessments[0]?.explanation.reasons[0]?.code, "explicit-intent-fit");
    assert.equal(result.assessments[0]?.rankingEvidence.candidateId, ids[0]);
    assert.equal(result.assessments.find(item => item.candidateId === ids[0])?.preOptimisationRank, 1);
    assert.equal(result.assessments.find(item => item.candidateId === ids[2])?.preOptimisationRank, 3);
  });

  it("never scores candidates whose hard-constraint evidence is unknown", () => {
    const records = new Map([
      [ids[0]!, metadata(ids[0]!)],
      [ids[1]!, metadata(ids[1]!)],
    ]);
    const result = run({ records });
    assert.equal(result.diagnostics.retrievedCount, 3);
    assert.equal(result.diagnostics.scoredCount, 2);
    assert.equal(result.diagnostics.needsEvidenceCount, 1);
    assert.equal(result.retrievalEligibility.needsEvidenceCandidates[0]?.candidate.canonicalId, ids[2]);
  });

  it("fails closed when an eligible candidate has no canonical item profile", () => {
    const incomplete = new Map([[ids[0]!, profile(ids[0]!, 0.9)]]);
    assert.throws(() => run({ profiles: incomplete }), /Missing ItemProfile/);
  });

  it("rejects non-normalised scorer output rather than silently clamping it", () => {
    const original = policies();
    assert.throws(() => recommendAnime({
      request: request(),
      now,
      index: new LocalAnimeIndex([profile(ids[0]!, 0.9)]),
      preferences: buildUserPreferenceProfile({ evidence: [], itemProfiles: [], asOf: now }),
      aggregates: aggregatePreferenceEvidence({ evidence: [], asOf: now }),
      eligibilityMetadataById: new Map([[ids[0]!, metadata(ids[0]!)] ]),
      catalogueSnapshotId: snapshotId,
      eligibilityFreshnessPolicy,
      userState,
      itemProfilesById: new Map([[ids[0]!, profile(ids[0]!, 0.9)]]),
      ...original,
      scoringPolicy: {
        policyVersion: "invalid-scorer-v1",
        score: () => 1.5,
      },
    }), /between 0 and 1/);
  });

  it("does not score candidates whose source facts have expired", () => {
    const staleRecord = metadata(ids[0]!);
    const old = "2026-10-01T12:00:00.000Z";
    const stale: SourceAttributedEligibilityRecord = {
      ...staleRecord,
      provenance: {
        format: {
          ...staleRecord.provenance.format!,
          observedAt: old,
          retrievedAt: old,
        },
      },
    };
    const result = run({ records: new Map([
      [ids[0]!, stale],
      [ids[1]!, metadata(ids[1]!)],
      [ids[2]!, metadata(ids[2]!)],
    ]) });
    assert.equal(result.diagnostics.retrievedCount, 3);
    assert.equal(result.diagnostics.needsEvidenceCount, 1);
    assert.equal(result.diagnostics.scoredCount, 2);
    assert.equal(result.retrievalEligibility.needsEvidenceCandidates[0]?.candidate.canonicalId, ids[0]);
    assert.equal(result.retrievalEligibility.diagnostics.metadataHydration.freshnessPolicyVersion, "service-freshness-v1");
  });

});
