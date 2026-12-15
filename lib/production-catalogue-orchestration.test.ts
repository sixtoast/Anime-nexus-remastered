import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
  type IdentityAssignment,
} from "./domain/anime-identity.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import type { AnimeIdentityRepository, ResolvedAnimeIdentityBatch } from "./anime-identity-repository.ts";
import type {
  ActiveProductionCatalogueGeneration,
  PostgresProductionCatalogueRepository,
} from "./postgres-production-catalogue-repository.ts";
import {
  buildAndActivateProductionCatalogue,
  previewProductionCatalogue,
} from "./production-catalogue-orchestration.ts";
import { validateProductionCatalogueSnapshot } from "./production-catalogue-snapshot.ts";

const fetchedAt = "2026-12-15T12:00:00.000Z";
function fact<T>(value: T | null) {
  return {
    value,
    provenance: { source: "anilist" as const, sourceField: "fixture", reliability: "provider-record" as const, fetchedAt },
  };
}
function record(id: number, adult: boolean | null = false): AnimeDetailRecord {
  return {
    identity: {
      canonicalId: null,
      anilistId: id,
      malId: null,
      providerIdentifiers: [createProviderIdentifier("anilist", id)],
      mappingEvidence: [],
      mappingStatus: "provider-only",
    },
    titles: { preferred: fact(`Anime ${id}`), english: fact(`Anime ${id}`), romaji: fact(null), native: fact(null) },
    synopsis: fact("A test synopsis."),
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
    adult: fact(adult),
    providerCoverAccent: fact(null),
    trailer: fact(null),
    relations: fact([]),
    recommendations: fact([]),
    sourceUrl: `https://anilist.co/anime/${id}`,
    fetchedAt,
    providerUpdatedAt: null,
  };
}
function identity(id: number) {
  return createResolvedAnimeIdentity({
    canonicalId: createCanonicalAnimeId(`orchestration-catalogue-${String(id).padStart(4, "0")}`),
    identifiers: [createProviderIdentifier("anilist", id)],
    mappingStatus: "provider-only",
  });
}
function coverageFor(recordCount: number) {
  return {
    provider: "anilist" as const,
    scope: "bounded-discovery-cohort" as const,
    slices: [{
      sort: "POPULARITY_DESC" as const,
      pageSize: 50,
      maxPages: 100,
      pagesFetched: 1,
      recordObservations: recordCount,
      hasMoreBeyondWindow: false,
    }],
    sourceRecordCount: recordCount,
    uniqueRecordCount: recordCount,
    duplicateObservationCount: 0,
  };
}
function batch(ids: readonly number[], revision = 12): ResolvedAnimeIdentityBatch {
  const identities = ids.map(identity);
  const assignments: IdentityAssignment[] = ids.map((id, index) => ({
    identifier: createProviderIdentifier("anilist", id),
    canonicalId: identities[index].canonicalId,
  }));
  return { revision, assignments, identities };
}
function active(generationId: string | null = null): ActiveProductionCatalogueGeneration {
  return {
    generationId,
    identityRevision: generationId ? 12 : null,
    activationVersion: generationId ? 1 : 0,
    activatedAt: generationId ? fetchedAt : null,
    currentIdentityRevision: 12,
    isCurrent: generationId !== null,
  };
}
function dependencies(identityBatch: ResolvedAnimeIdentityBatch) {
  const calls: string[] = [];
  const identityRepository = {
    async readResolvedIdentities(identifiers: Parameters<AnimeIdentityRepository["readResolvedIdentities"]>[0]) {
      calls.push("read-identities");
      assert.deepEqual(identifiers.map(item => item.id), identityBatch.assignments.map(item => item.identifier.id));
      return identityBatch;
    },
  };
  let persistedGenerationId: string | null = null;
  const catalogueRepository = {
    async persistGeneration(snapshot: Parameters<PostgresProductionCatalogueRepository["persistGeneration"]>[0]) {
      calls.push("persist");
      persistedGenerationId = snapshot.generationId;
      return snapshot;
    },
    async readActiveGeneration() {
      calls.push("read-active");
      return active();
    },
    async activateGeneration(input: Parameters<PostgresProductionCatalogueRepository["activateGeneration"]>[0]) {
      calls.push("activate");
      assert.equal(input.generationId, persistedGenerationId);
      assert.equal(input.expectedActiveGenerationId, null);
      assert.equal(input.expectedIdentityRevision, identityBatch.revision);
      return active(input.generationId);
    },
  };
  return {
    calls,
    identityRepository: identityRepository as Pick<AnimeIdentityRepository, "readResolvedIdentities">,
    catalogueRepository: catalogueRepository as unknown as Pick<
      PostgresProductionCatalogueRepository,
      "persistGeneration" | "readActiveGeneration" | "activateGeneration"
    >,
  };
}

describe("production catalogue build and activation orchestration", () => {
  it("reads one identity revision, builds, persists, then activates with CAS", async () => {
    const deps = dependencies(batch([1, 2]));
    const result = await buildAndActivateProductionCatalogue({
      records: [record(1), record(2)],
      identityRepository: deps.identityRepository,
      catalogueRepository: deps.catalogueRepository,
      coverage: coverageFor(2),
      createdAt: fetchedAt,
    });

    assert.deepEqual(deps.calls, ["read-identities", "persist", "read-active", "activate"]);
    assert.equal(result.snapshot.identityRevision, 12);
    assert.equal(result.snapshot.profileCount, 2);
    assert.equal(result.activation.generationId, result.snapshot.generationId);
    assert.deepEqual(result.diagnostics, {
      inputRecordCount: 2,
      indexedProfileCount: 2,
      excludedAdultOrUnknownCount: 0,
      excludedUnresolvedIdentityCount: 0,
    });
  });

  it("excludes records with no canonical assignment and adult/unknown records", async () => {
    const deps = dependencies(batch([1]));
    const result = await buildAndActivateProductionCatalogue({
      records: [record(1), record(2), record(3, null)],
      identityRepository: {
        async readResolvedIdentities() {
          deps.calls.push("read-identities");
          return batch([1]);
        },
      },
      catalogueRepository: deps.catalogueRepository,
      coverage: coverageFor(3),
      createdAt: fetchedAt,
    });

    assert.equal(result.snapshot.profileCount, 1);
    assert.equal(result.diagnostics.excludedUnresolvedIdentityCount, 1);
    assert.equal(result.diagnostics.excludedAdultOrUnknownCount, 1);
  });

  it("rejects duplicate provider records before repository access", async () => {
    const deps = dependencies(batch([1]));
    await assert.rejects(buildAndActivateProductionCatalogue({
      records: [record(1), record(1)],
      identityRepository: deps.identityRepository,
      catalogueRepository: deps.catalogueRepository,
      coverage: coverageFor(2),
      createdAt: fetchedAt,
    }), /Duplicate AniList record/);
    assert.deepEqual(deps.calls, []);
  });

  it("does not persist or activate an empty or fully unresolved generation", async () => {
    const deps = dependencies(batch([]));
    await assert.rejects(buildAndActivateProductionCatalogue({
      records: [record(99)],
      identityRepository: {
        async readResolvedIdentities() {
          deps.calls.push("read-identities");
          return batch([]);
        },
      },
      catalogueRepository: deps.catalogueRepository,
      coverage: coverageFor(1),
      createdAt: fetchedAt,
    }), /Cannot create an empty production catalogue generation/);
    assert.deepEqual(deps.calls, ["read-identities"]);
  });

  it("previews and validates a generation with one identity read and no persistence dependency", async () => {
    const deps = dependencies(batch([1, 2]));
    const preview = await previewProductionCatalogue({
      records: [record(1), record(2)],
      identityRepository: deps.identityRepository,
      coverage: coverageFor(2),
      createdAt: fetchedAt,
    });

    assert.deepEqual(deps.calls, ["read-identities"]);
    assert.equal(preview.previewOnly, true);
    assert.equal(validateProductionCatalogueSnapshot(preview.snapshot), preview.snapshot);
    assert.equal(preview.snapshot.profileCount, 2);
    assert.equal(preview.diagnostics.generationId, preview.snapshot.generationId);
    assert.equal(preview.diagnostics.contentSha256, preview.snapshot.contentSha256);
    assert.equal(preview.diagnostics.identityRevision, 12);
    assert.equal(preview.diagnostics.configuredWindows, "fetched-through-end");
    assert.equal(preview.diagnostics.truncatedSliceCount, 0);
    assert.equal("activation" in preview, false);
  });

  it("reports adult, unresolved and bounded-window exclusions without writing", async () => {
    const deps = dependencies(batch([1]));
    const records = [record(1), record(2), ...Array.from({ length: 48 }, (_, index) => record(index + 3, true))];
    const coverage = {
      ...coverageFor(50),
      slices: [{
        sort: "POPULARITY_DESC" as const,
        pageSize: 50,
        maxPages: 100,
        pagesFetched: 1,
        recordObservations: 50,
        hasMoreBeyondWindow: true,
      }],
      sourceRecordCount: 50,
      uniqueRecordCount: 50,
      duplicateObservationCount: 0,
    };
    const preview = await previewProductionCatalogue({
      records,
      identityRepository: {
        async readResolvedIdentities() {
          deps.calls.push("read-identities");
          return batch([1]);
        },
      },
      coverage,
      createdAt: fetchedAt,
    });

    assert.deepEqual(deps.calls, ["read-identities"]);
    assert.equal(preview.snapshot.profileCount, 1);
    assert.equal(preview.diagnostics.excludedUnresolvedIdentityCount, 1);
    assert.equal(preview.diagnostics.excludedAdultOrUnknownCount, 48);
    assert.equal(preview.diagnostics.configuredWindows, "truncated-at-window");
    assert.equal(preview.diagnostics.truncatedSliceCount, 1);
  });

});
