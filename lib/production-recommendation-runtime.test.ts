import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId, createProviderIdentifier, createResolvedAnimeIdentity } from "./domain/anime-identity.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import { buildProductionCatalogueSnapshot } from "./production-catalogue-snapshot.ts";
import type { ActiveProductionCatalogueGeneration } from "./postgres-production-catalogue-repository.ts";
import { loadActiveProductionRecommendationRuntime } from "./production-recommendation-runtime.ts";

const fetchedAt = "2026-12-16T12:00:00.000Z";
const canonicalId = createCanonicalAnimeId("01JACTIVEGENERATION0001");
function fact<T>(value: T | null) {
  return {
    value,
    provenance: {
      source: "anilist" as const,
      sourceField: "fixture",
      reliability: "provider-record" as const,
      fetchedAt,
    },
  };
}
function record(): AnimeDetailRecord {
  return {
    identity: {
      canonicalId: null,
      anilistId: 101,
      malId: null,
      providerIdentifiers: [createProviderIdentifier("anilist", 101)],
      mappingEvidence: [],
      mappingStatus: "provider-only",
    },
    titles: { preferred: fact("Runtime fixture"), english: fact("Runtime fixture"), romaji: fact(null), native: fact(null) },
    synopsis: fact("A runtime fixture."),
    format: fact("TV"),
    status: fact("FINISHED"),
    season: fact("SPRING"),
    seasonYear: fact(2024),
    startDate: fact("2024-04-01"),
    endDate: fact(null),
    episodes: fact(12),
    episodeDurationMinutes: fact(24),
    genres: fact(["Action"]),
    tags: fact([]),
    studios: fact([]),
    averageScore: fact(80),
    meanScore: fact(80),
    popularity: fact(1000),
    favourites: fact(10),
    adult: fact(false),
    providerCoverAccent: fact(null),
    trailer: fact(null),
    relations: fact([]),
    recommendations: fact([]),
    sourceUrl: "https://anilist.co/anime/101",
    fetchedAt,
    providerUpdatedAt: null,
  };
}
function snapshot() {
  return buildProductionCatalogueSnapshot({
    records: [record()],
    identitiesByAniListId: new Map([[101, createResolvedAnimeIdentity({
      canonicalId,
      identifiers: [createProviderIdentifier("anilist", 101)],
      mappingStatus: "provider-only",
    })]]),
    identityRevision: 7,
    createdAt: fetchedAt,
    coverage: {
      provider: "anilist",
      scope: "bounded-discovery-cohort",
      slices: [{
        sort: "POPULARITY_DESC",
        pageSize: 50,
        maxPages: 100,
        pagesFetched: 1,
        recordObservations: 1,
        hasMoreBeyondWindow: false,
      }],
      sourceRecordCount: 1,
      uniqueRecordCount: 1,
      duplicateObservationCount: 0,
    },
  }).snapshot;
}
function active(generationId: string, revision = 7): ActiveProductionCatalogueGeneration {
  return {
    generationId,
    identityRevision: revision,
    activationVersion: 3,
    activatedAt: fetchedAt,
    currentIdentityRevision: revision,
    isCurrent: true,
  };
}

describe("active production recommendation runtime", () => {
  it("assembles index, profile and generation-bound eligibility maps from one active snapshot", async () => {
    const built = snapshot();
    const repository = {
      async readActiveGenerationSnapshot() {
        return { status: "ready" as const, active: active(built.generationId), snapshot: built };
      },
    };
    const result = await loadActiveProductionRecommendationRuntime({ repository });
    assert.equal(result.status, "ready");
    if (result.status !== "ready") return;
    assert.equal(result.catalogueSnapshotId, built.generationId);
    assert.equal(result.index.size, 1);
    assert.equal(result.itemProfilesById.size, 1);
    assert.equal(result.eligibilityMetadataById.size, 1);
    assert.ok(result.itemProfilesById.has(canonicalId));
    assert.equal(result.eligibilityMetadataById.get(canonicalId)?.catalogueSnapshotId, built.generationId);
    assert.equal(result.diagnostics.activationVersion, 3);
    assert.equal(result.diagnostics.identityRevision, 7);
  });

  it("propagates empty and stale repository states without building an index", async () => {
    const empty = {
      generationId: null, identityRevision: null, activationVersion: 0,
      activatedAt: null, currentIdentityRevision: 7, isCurrent: false,
    } satisfies ActiveProductionCatalogueGeneration;
    const emptyResult = await loadActiveProductionRecommendationRuntime({
      repository: { async readActiveGenerationSnapshot() { return { status: "empty" as const, active: empty }; } },
    });
    assert.equal(emptyResult.status, "empty");

    const stale = active("catalogue-aaaaaaaaaaaaaaaaaaaaaaaa", 6);
    const staleResult = await loadActiveProductionRecommendationRuntime({
      repository: { async readActiveGenerationSnapshot() { return { status: "stale" as const, active: stale }; } },
    });
    assert.equal(staleResult.status, "stale");
  });

  it("rejects a repository result whose active pointer does not match its snapshot", async () => {
    const built = snapshot();
    const repository = {
      async readActiveGenerationSnapshot() {
        return {
          status: "ready" as const,
          active: active("catalogue-aaaaaaaaaaaaaaaaaaaaaaaa"),
          snapshot: built,
        };
      },
    };
    await assert.rejects(loadActiveProductionRecommendationRuntime({ repository }), /pointer and snapshot/);
  });
});
