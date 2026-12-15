import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildProductionCatalogueSnapshot,
  type ProductionCatalogueCoverage,
} from "./production-catalogue-snapshot.ts";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import {
  createPreferenceEvidence,
  type RecommendationRequest,
} from "./domain/recommendation.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import { createProductionRecommendationCatalogueContext } from "./production-recommendation-context.ts";
import { buildUserPreferenceProjections } from "./user-preference-profile.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { RecommendationPreferenceContext } from "./recommendation-feedback-service.ts";
import { recommendAnimeFromProductionContext } from "./production-recommendation-service.ts";

const now = "2026-12-15T12:00:00.000Z";
const canonicalId = createCanonicalAnimeId("production-service-001");
const userState: RecommendationEligibilityUserState = {
  blockedIds: [], hiddenIds: [], alreadySeenIds: [], inProgressIds: [], deferred: [],
};
function fact<T>(value: T | null) {
  return {
    value,
    provenance: { source: "anilist" as const, sourceField: "fixture", reliability: "provider-record" as const, fetchedAt: now },
  };
}
function record(): AnimeDetailRecord {
  return {
    identity: {
      canonicalId: null, anilistId: 1, malId: null,
      providerIdentifiers: [createProviderIdentifier("anilist", 1)],
      mappingEvidence: [], mappingStatus: "provider-only",
    },
    titles: { preferred: fact("Production Service Test"), english: fact("Production Service Test"), romaji: fact(null), native: fact(null) },
    synopsis: fact("A source synopsis about action."),
    format: fact("TV"), status: fact("FINISHED"), season: fact("SPRING"),
    seasonYear: fact(2024), startDate: fact("2024-04-01"), endDate: fact(null),
    episodes: fact(12), episodeDurationMinutes: fact(24), genres: fact(["Action"]),
    tags: fact([{ id: 10, name: "Found Family", category: "Theme", rank: 80,
      isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false }]),
    studios: fact(["Studio"]), averageScore: fact(80), meanScore: fact(80),
    popularity: fact(1000), favourites: fact(10), adult: fact(false),
    providerCoverAccent: fact(null), trailer: fact(null), relations: fact([]),
    recommendations: fact([]), sourceUrl: "https://anilist.co/anime/1",
    fetchedAt: now, providerUpdatedAt: null,
  };
}
function resolvedIdentity() {
  return createResolvedAnimeIdentity({
    canonicalId,
    identifiers: [createProviderIdentifier("anilist", 1)],
    mappingStatus: "provider-only",
  });
}
function snapshot() {
  const coverage: ProductionCatalogueCoverage = {
    provider: "anilist", scope: "bounded-discovery-cohort",
    slices: [{
      sort: "POPULARITY_DESC", pageSize: 50, maxPages: 100,
      pagesFetched: 1, recordObservations: 1, hasMoreBeyondWindow: false,
    }],
    sourceRecordCount: 1, uniqueRecordCount: 1, duplicateObservationCount: 0,
  };
  return buildProductionCatalogueSnapshot({
    records: [record()],
    identitiesByAniListId: new Map([[1, resolvedIdentity()]]),
    identityRevision: 5,
    createdAt: now,
    coverage,
  }).snapshot;
}
function request(): RecommendationRequest {
  return {
    task: "mood",
    limit: 1,
    requestId: "production-context-request",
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
  it("runs cold-start recommendations from one production catalogue generation", () => {
    const catalogue = createProductionRecommendationCatalogueContext(snapshot());
    const result = recommendAnimeFromProductionContext({
      request: request(), now, catalogue, preferenceContext: null, userState,
      scoringPolicy, listPolicy, explanationPolicy,
    });
    assert.equal(result.catalogueSnapshotId, catalogue.catalogueSnapshotId);
    assert.equal(result.identityRevision, 5);
    assert.equal(result.preferenceSource, "cold-start");
    assert.equal(result.preferenceSnapshotRevision, null);
    assert.equal(result.recommendation.diagnostics.scoredCount, 1);
    assert.equal(result.recommendation.list.selected[0]?.canonicalId, canonicalId);
  });

  it("retains the exact consented preference ledger revision in the run envelope", () => {
    const catalogue = createProductionRecommendationCatalogueContext(snapshot());
    const evidence = [createPreferenceEvidence({
      itemId: canonicalId, feature: "action-intensity", event: "explicit-like",
      strength: 1, confidence: 1, occurredAt: now, sourceEventId: "production-context-like",
    })];
    const projections = buildUserPreferenceProjections({
      evidence, itemProfiles: [...catalogue.itemProfilesById.values()], asOf: now,
    });
    const preferenceContext: RecommendationPreferenceContext = {
      snapshotRevision: 12,
      preferences: projections.preferences,
      aggregates: projections.aggregates,
    };
    const result = recommendAnimeFromProductionContext({
      request: request(), now, catalogue, preferenceContext, userState,
      scoringPolicy, listPolicy, explanationPolicy,
    });
    assert.equal(result.preferenceSource, "consented-ledger");
    assert.equal(result.preferenceSnapshotRevision, 12);
    assert.equal(result.recommendation.assessments[0]?.preferenceMatch.stable.matchedFeatureCount, 1);
  });

  it("rejects eligibility metadata borrowed from a different catalogue generation", () => {
    const catalogue = createProductionRecommendationCatalogueContext(snapshot());
    const [id, metadata] = [...catalogue.eligibilityMetadataById.entries()][0]!;
    const mismatchedCatalogue = {
      ...catalogue,
      eligibilityMetadataById: new Map([[id, {
        ...metadata,
        catalogueSnapshotId: "catalogue-000000000000000000000000",
      }]]),
    };
    assert.throws(() => recommendAnimeFromProductionContext({
      request: request(), now, catalogue: mismatchedCatalogue, preferenceContext: null, userState,
      scoringPolicy, listPolicy, explanationPolicy,
    }), /does not match the active catalogue generation/);
  });

  it("rejects preference projections from a different as-of timestamp", () => {
    const catalogue = createProductionRecommendationCatalogueContext(snapshot());
    const projections = buildUserPreferenceProjections({
      evidence: [], itemProfiles: [], asOf: "2026-12-14T12:00:00.000Z",
    });
    const preferenceContext: RecommendationPreferenceContext = {
      snapshotRevision: 1,
      preferences: projections.preferences,
      aggregates: projections.aggregates,
    };
    assert.throws(() => recommendAnimeFromProductionContext({
      request: request(), now, catalogue, preferenceContext, userState,
      scoringPolicy, listPolicy, explanationPolicy,
    }), /as-of timestamp/);
  });
});
