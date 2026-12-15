import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import {
  createPreferenceEvidence,
  type RecommendationRequest,
} from "./domain/recommendation.ts";
import { mapAniListMediaRecord, type AniListMedia } from "./anime-catalogue.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import {
  buildProductionCatalogueSnapshot,
  type ProductionCatalogueCoverage,
} from "./production-catalogue-snapshot.ts";
import { createProductionRecommendationCatalogueContext } from "./production-recommendation-context.ts";
import { buildUserPreferenceProjections } from "./user-preference-profile.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { RecommendationPreferenceContext } from "./recommendation-feedback-service.ts";
import { recommendAnimeFromProductionContext } from "./production-recommendation-service.ts";

const now = "2026-12-16T10:00:00.000Z";
const canonicalId = createCanonicalAnimeId("01JPRODSERVICE001");
const userState: RecommendationEligibilityUserState = {
  blockedIds: [], hiddenIds: [], alreadySeenIds: [], inProgressIds: [], deferred: [],
};
const freshnessPolicy: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "production-eligibility-test-v1",
  maxAgeMsByField: {
    format: 30 * 86_400_000,
    episodes: 7 * 86_400_000,
    episodeDurationMinutes: 7 * 86_400_000,
    totalRuntimeMinutes: 7 * 86_400_000,
    releaseYear: 365 * 86_400_000,
    audioLanguages: 7 * 86_400_000,
    hasDub: 7 * 86_400_000,
    contentTags: 7 * 86_400_000,
    availability: 86_400_000,
  },
};
function record() {
  const media: AniListMedia = {
    id: 1, idMal: null, format: "TV", episodes: 12, duration: 24,
    seasonYear: 2024, startDate: { year: 2024, month: 4, day: 1 },
    genres: ["Action"], isAdult: false,
  };
  return mapAniListMediaRecord(media, "2026-12-16T09:00:00.000Z");
}
function catalogue() {
  const identity = createResolvedAnimeIdentity({
    canonicalId,
    identifiers: [createProviderIdentifier("anilist", 1)],
    mappingStatus: "provider-only",
  });
  const identities = new Map([[1, identity]]);
  const records = [record()];
  const coverage: ProductionCatalogueCoverage = {
    provider: "anilist", scope: "bounded-discovery-cohort",
    slices: [{
      sort: "POPULARITY_DESC", pageSize: 50, maxPages: 100,
      pagesFetched: 1, recordObservations: 1, hasMoreBeyondWindow: false,
    }],
    sourceRecordCount: 1, uniqueRecordCount: 1, duplicateObservationCount: 0,
  };
  const snapshot = buildProductionCatalogueSnapshot({
    records, identitiesByAniListId: identities, identityRevision: 5,
    createdAt: now, coverage,
  }).snapshot;
  return createProductionRecommendationCatalogueContext({
    snapshot, records, identitiesByAniListId: identities,
    eligibilityFreshnessPolicy: freshnessPolicy,
  });
}
function request(): RecommendationRequest {
  return {
    task: "mood", limit: 1, requestId: "production-context-request",
    requestedAt: now,
    featureTargets: [{ feature: "action-intensity", direction: "prefer", importance: "strong" }],
  };
}
const scoringPolicy = { policyVersion: "injected-test-v1", score: () => 0.8 };
const listPolicy = {
  policyVersion: "list-test-v1", maxItems: 1, maxPerFranchise: null,
  diversityWeight: 0, minimumRelevance: 0,
  relationshipConfidenceThreshold: 0.8, minimumComparableFeatures: 1,
};
const explanationPolicy = {
  policyVersion: "explanation-test-v1", minimumFit: 0.5,
  minimumCandidateConfidence: 0.8, minimumCandidateCoverage: 0.8,
  minimumPreferenceCoverage: 0.5, horizons: ["stable", "recent", "session"] as const,
  includeClusters: true, includeExplicitIntent: true, maxReasons: 5,
};

describe("production recommendation service assembly", () => {
  it("runs cold-start recommendations from one production generation and freshness policy", () => {
    const productionCatalogue = catalogue();
    const result = recommendAnimeFromProductionContext({
      request: request(), now, catalogue: productionCatalogue,
      preferenceContext: null, userState, scoringPolicy, listPolicy, explanationPolicy,
    });
    assert.equal(result.catalogueSnapshotId, productionCatalogue.catalogueSnapshotId);
    assert.equal(result.identityRevision, 5);
    assert.equal(result.eligibilityFreshnessPolicyVersion, freshnessPolicy.policyVersion);
    assert.equal(result.preferenceSource, "cold-start");
    assert.equal(result.preferenceSnapshotRevision, null);
    assert.equal(result.recommendation.diagnostics.scoredCount, 1);
    assert.equal(result.recommendation.list.selected[0]?.canonicalId, canonicalId);
  });

  it("retains the exact consented preference ledger revision in the run envelope", () => {
    const productionCatalogue = catalogue();
    const evidence = [createPreferenceEvidence({
      itemId: canonicalId, feature: "action-intensity", event: "explicit-like",
      strength: 1, confidence: 1, occurredAt: now, sourceEventId: "production-context-like",
    })];
    const projections = buildUserPreferenceProjections({
      evidence, itemProfiles: [...productionCatalogue.itemProfilesById.values()], asOf: now,
    });
    const preferenceContext: RecommendationPreferenceContext = {
      snapshotRevision: 12,
      preferences: projections.preferences,
      aggregates: projections.aggregates,
    };
    const result = recommendAnimeFromProductionContext({
      request: request(), now, catalogue: productionCatalogue,
      preferenceContext, userState, scoringPolicy, listPolicy, explanationPolicy,
    });
    assert.equal(result.preferenceSource, "consented-ledger");
    assert.equal(result.preferenceSnapshotRevision, 12);
    assert.equal(result.recommendation.assessments[0]?.preferenceMatch.stable.matchedFeatureCount, 1);
  });

  it("rejects eligibility metadata borrowed from a different catalogue generation", () => {
    const productionCatalogue = catalogue();
    const [id, metadata] = [...productionCatalogue.eligibilityMetadataById.entries()][0]!;
    const mismatchedCatalogue = {
      ...productionCatalogue,
      eligibilityMetadataById: new Map([[id, {
        ...metadata, catalogueSnapshotId: "catalogue-000000000000000000000000",
      }]]),
    };
    assert.throws(() => recommendAnimeFromProductionContext({
      request: request(), now, catalogue: mismatchedCatalogue,
      preferenceContext: null, userState, scoringPolicy, listPolicy, explanationPolicy,
    }), /does not match the active catalogue generation/);
  });

  it("rejects preference projections from a different as-of timestamp", () => {
    const productionCatalogue = catalogue();
    const projections = buildUserPreferenceProjections({
      evidence: [], itemProfiles: [], asOf: "2026-12-15T10:00:00.000Z",
    });
    const preferenceContext: RecommendationPreferenceContext = {
      snapshotRevision: 1,
      preferences: projections.preferences,
      aggregates: projections.aggregates,
    };
    assert.throws(() => recommendAnimeFromProductionContext({
      request: request(), now, catalogue: productionCatalogue,
      preferenceContext, userState, scoringPolicy, listPolicy, explanationPolicy,
    }), /as-of timestamp/);
  });
});
