import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { ItemProfile, PreferenceEvidence, RecommendationRequest } from "./domain/recommendation.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";
import type { SourceAttributedEligibilityRecord, EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import { buildUserPreferenceProfile } from "./user-preference-profile.ts";
import { aggregatePreferenceEvidence } from "./recommendation-preferences.ts";
import type { RecommendationFeedbackService, ConsentedPreferenceSnapshot } from "./recommendation-feedback-service.ts";
import type { ProductionCatalogueRuntimeContext } from "./production-catalogue-runtime.ts";
import type { RecommendationScoringPolicy } from "./recommendation-service.ts";
import {
  recommendFromProductionCatalogue,
  type ProductionRecommendationInput,
} from "./production-recommendation-orchestration.ts";

const now = "2026-12-16T12:00:00.000Z";
const generationId = "catalogue-aaaaaaaaaaaaaaaaaaaaaaaa";
const ids = [
  createCanonicalAnimeId("01JPRODREC0001"),
  createCanonicalAnimeId("01JPRODREC0002"),
];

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
      ruleVersion: "production-orchestration-test-v1",
    }],
  };
}

function eligibility(canonicalId: typeof ids[number]): SourceAttributedEligibilityRecord {
  return {
    schemaVersion: 1,
    canonicalId,
    catalogueSnapshotId: generationId,
    capturedAt: now,
    facts: {
      format: "TV",
      episodes: 12,
      episodeDurationMinutes: 24,
      totalRuntimeMinutes: null,
      releaseYear: 2024,
      audioLanguages: null,
      hasDub: null,
      contentTags: null,
      availability: null,
    },
    provenance: {
      format: {
        source: "anilist",
        sourceField: "Media.format",
        sourceRef: `anilist:${canonicalId}:Media.format`,
        observedAt: now,
        retrievedAt: now,
        freshness: "current",
      },
    },
  };
}

function runtime(): ProductionCatalogueRuntimeContext {
  const profiles = [profile(ids[0], 0.9), profile(ids[1], 0.7)];
  return {
    generationId,
    identityRevision: 9,
    profileCount: profiles.length,
    index: new LocalAnimeIndex(profiles),
    itemProfilesById: new Map(profiles.map(item => [item.canonicalId, item])),
    eligibilityMetadataById: new Map(profiles.map(item => [item.canonicalId, eligibility(item.canonicalId)])),
  };
}

const freshnessPolicy: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "production-test-freshness-v1",
  maxAgeMsByField: {
    format: 30 * 86_400_000,
    episodes: 30 * 86_400_000,
    episodeDurationMinutes: 30 * 86_400_000,
    totalRuntimeMinutes: 30 * 86_400_000,
    releaseYear: 365 * 86_400_000,
    releaseStatus: 30 * 86_400_000,
    audioLanguages: 7 * 86_400_000,
    hasDub: 7 * 86_400_000,
    contentTags: 30 * 86_400_000,
    availability: 86_400_000,
  },
};
const userState: RecommendationEligibilityUserState = {
  blockedIds: [],
  hiddenIds: [],
  alreadySeenIds: [],
  inProgressIds: [],
  deferred: [],
};
const request: RecommendationRequest = {
  task: "mood",
  requestId: "production-orchestration-test",
  requestedAt: now,
  limit: 2,
  featureTargets: [{ feature: "romance", direction: "prefer", importance: "strong" }],
  hardConstraints: { formats: ["TV"] },
};
const scoringPolicy: RecommendationScoringPolicy = {
  policyVersion: "injected-test-scorer-v1",
  score: ({ evidence }) => evidence.explicitIntent[0]?.fit ?? 0,
};
const policies = {
  scoringPolicy,
  listPolicy: {
    policyVersion: "injected-test-list-v1",
    maxItems: 10,
    maxPerFranchise: null,
    diversityWeight: 0,
    minimumRelevance: 0,
    relationshipConfidenceThreshold: 0.8,
    minimumComparableFeatures: 1,
  },
  explanationPolicy: {
    policyVersion: "injected-test-explanation-v1",
    minimumFit: 0.5,
    minimumCandidateConfidence: 0.8,
    minimumCandidateCoverage: 0.8,
    minimumPreferenceCoverage: 0.5,
    horizons: ["stable", "recent", "session"] as const,
    includeClusters: true,
    includeExplicitIntent: true,
    maxReasons: 5,
  },
};

function emptySnapshot(input: {
  asOf: string;
  itemProfiles: readonly ItemProfile[];
}): ConsentedPreferenceSnapshot {
  const evidence: PreferenceEvidence[] = [];
  return {
    snapshotRevision: 17,
    asOf: input.asOf,
    preferences: buildUserPreferenceProfile({
      evidence,
      itemProfiles: input.itemProfiles,
      asOf: input.asOf,
    }),
    aggregates: aggregatePreferenceEvidence({ evidence, asOf: input.asOf }),
  };
}

function input(feedbackService: Pick<RecommendationFeedbackService, "buildPreferenceSnapshot">): ProductionRecommendationInput {
  return {
    catalogue: runtime(),
    feedbackService,
    request,
    now,
    userState,
    eligibilityFreshnessPolicy: freshnessPolicy,
    ...policies,
  };
}

describe("production recommendation request orchestration", () => {
  it("binds the exact catalogue generation to one consented preference snapshot and the unified service", async () => {
    let calledWith: { asOf: string; ids: string[] } | null = null;
    const feedbackService = {
      async buildPreferenceSnapshot(value: { asOf: string; itemProfiles: readonly ItemProfile[] }) {
        calledWith = { asOf: value.asOf, ids: value.itemProfiles.map(item => item.canonicalId) };
        return emptySnapshot(value);
      },
    };
    const result = await recommendFromProductionCatalogue(input(feedbackService));

    assert.deepEqual(calledWith, { asOf: now, ids });
    assert.equal(result.catalogueSnapshotId, generationId);
    assert.equal(result.identityRevision, 9);
    assert.equal(result.preferenceSnapshotRevision, 17);
    assert.equal(result.personalisation, "consented");
    assert.equal(result.recommendation.request.requestId, request.requestId);
    assert.equal(result.recommendation.diagnostics.scoredCount, 2);
  });

  it("falls back to an empty content-only preference context when consent is unavailable", async () => {
    let called = 0;
    const feedbackService = {
      async buildPreferenceSnapshot() {
        called += 1;
        return null;
      },
    };
    const result = await recommendFromProductionCatalogue(input(feedbackService));

    assert.equal(called, 1);
    assert.equal(result.personalisation, "content-only");
    assert.equal(result.preferenceSnapshotRevision, null);
    assert.equal(result.catalogueSnapshotId, generationId);
    assert.equal(result.recommendation.diagnostics.scoredCount, 2);
  });

  it("rejects a consented preference snapshot built for a different request timestamp", async () => {
    const feedbackService = {
      async buildPreferenceSnapshot(value: { asOf: string; itemProfiles: readonly ItemProfile[] }) {
        const snapshot = emptySnapshot(value);
        return { ...snapshot, asOf: "2026-12-15T12:00:00.000Z" };
      },
    };
    await assert.rejects(
      recommendFromProductionCatalogue(input(feedbackService)),
      /timestamps must match the request/,
    );
  });

  it("rejects a runtime eligibility map bound to a different catalogue generation", async () => {
    const catalogue = runtime();
    const entries = [...catalogue.eligibilityMetadataById.entries()];
    const [firstId, firstMetadata] = entries[0]!;
    const wrongMetadata = { ...firstMetadata, catalogueSnapshotId: "catalogue-bbbbbbbbbbbbbbbbbbbbbbbb" };
    const invalidCatalogue: ProductionCatalogueRuntimeContext = {
      ...catalogue,
      eligibilityMetadataById: new Map(entries.map(([id, metadata], index) =>
        [id, index === 0 ? wrongMetadata : metadata] as const,
      )),
    };
    const feedbackService = {
      async buildPreferenceSnapshot() { return null; },
    };
    await assert.rejects(
      recommendFromProductionCatalogue({ ...input(feedbackService), catalogue: invalidCatalogue }),
      /do not share one exact generation/,
    );
  });
});
