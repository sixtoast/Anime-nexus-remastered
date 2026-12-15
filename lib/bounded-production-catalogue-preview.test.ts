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
import type { AniListProductionCataloguePage } from "./anilist-production-catalogue-source.ts";
import type { AnimeCatalogueBatchResult } from "./anime-catalogue-batch.ts";
import { validateProductionCatalogueSnapshot } from "./production-catalogue-snapshot.ts";
import {
  ProductionCatalogueCollectionError,
} from "./production-catalogue-collection.ts";
import { previewBoundedProductionCatalogue } from "./bounded-production-catalogue-preview.ts";

const fetchedAt = "2026-12-16T12:00:00.000Z";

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

function record(id: number): AnimeDetailRecord {
  return {
    identity: {
      canonicalId: null,
      anilistId: id,
      malId: null,
      providerIdentifiers: [createProviderIdentifier("anilist", id)],
      mappingEvidence: [],
      mappingStatus: "provider-only",
    },
    titles: {
      preferred: fact(`Preview Anime ${id}`),
      english: fact(null),
      romaji: fact(null),
      native: fact(null),
    },
    synopsis: fact("A bounded preview fixture."),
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
    sourceUrl: `https://anilist.co/anime/${id}`,
    fetchedAt,
    providerUpdatedAt: null,
  };
}

function discoveryPage(input: {
  readonly page: number;
  readonly sort: AniListProductionCataloguePage["sort"];
  readonly ids: readonly number[];
  readonly hasNextPage?: boolean;
}): AniListProductionCataloguePage {
  return {
    page: input.page,
    perPage: 2,
    sort: input.sort,
    hasNextPage: input.hasNextPage ?? false,
    records: input.ids.map(record),
    rateLimit: { limit: 30, remaining: 20, resetAt: null },
  };
}

function hydrated(ids: readonly number[]): AnimeCatalogueBatchResult {
  return { status: "ok", requestedIds: [...ids], records: ids.map(record), fetchedAt };
}

function identityBatch(ids: readonly number[], revision = 21): ResolvedAnimeIdentityBatch {
  const identities = ids.map(id => createResolvedAnimeIdentity({
    canonicalId: createCanonicalAnimeId(`bounded-preview-canonical-${String(id).padStart(4, "0")}`),
    identifiers: [createProviderIdentifier("anilist", id)],
    mappingStatus: "provider-only",
  }));
  const assignments: IdentityAssignment[] = ids.map((id, index) => ({
    identifier: createProviderIdentifier("anilist", id),
    canonicalId: identities[index]!.canonicalId,
  }));
  return { revision, assignments, identities };
}

function identityRepository(ids: readonly number[], calls: string[]) {
  return {
    async readResolvedIdentities(
      identifiers: Parameters<AnimeIdentityRepository["readResolvedIdentities"]>[0],
    ) {
      calls.push("read-identities");
      assert.deepEqual(identifiers.map(item => item.id), ids.map(String));
      return identityBatch(ids);
    },
  };
}

describe("bounded production catalogue preview pipeline", () => {
  it("composes discovery, exact-ID hydration and one identity snapshot into a validated preview", async () => {
    const calls: string[] = [];
    const source = {
      async fetchPage(input: {
        readonly page: number;
        readonly perPage: number;
        readonly sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC";
      }) {
        calls.push(`discover:${input.sort}:${input.page}`);
        return {
          status: "ok" as const,
          page: discoveryPage({ page: input.page, sort: input.sort, ids: [1, 2] }),
        };
      },
    };
    const result = await previewBoundedProductionCatalogue({
      collection: {
        source,
        slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 2 }],
        hydrateBatch: async ids => {
          calls.push("hydrate");
          return hydrated(ids);
        },
        providerRequestIntervalMs: 0,
      },
      identityRepository: identityRepository([1, 2], calls),
      createdAt: fetchedAt,
    });

    assert.deepEqual(calls, ["discover:ID_DESC:1", "hydrate", "read-identities"]);
    assert.equal(result.previewOnly, true);
    assert.equal(result.preview.previewOnly, true);
    assert.equal(validateProductionCatalogueSnapshot(result.preview.snapshot), result.preview.snapshot);
    assert.equal(result.preview.snapshot.profileCount, 2);
    assert.equal(result.preview.snapshot.identityRevision, 21);
    assert.equal(result.preview.diagnostics.configuredWindows, "fetched-through-end");
    assert.equal(result.collectionDiagnostics.uniqueDiscoveredIdCount, 2);
    assert.equal(result.collectionDiagnostics.hydratedRecordCount, 2);
    assert.equal(result.preview.snapshot.coverage.sourceRecordCount, 2);
  });

  it("propagates duplicate observations and configured-window truncation into the preview", async () => {
    const calls: string[] = [];
    const source = {
      async fetchPage(input: {
        readonly page: number;
        readonly perPage: number;
        readonly sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC";
      }) {
        return {
          status: "ok" as const,
          page: discoveryPage({
            page: input.page,
            sort: input.sort,
            ids: input.sort === "ID_DESC" ? [1, 2] : [2, 3],
            hasNextPage: true,
          }),
        };
      },
    };
    const result = await previewBoundedProductionCatalogue({
      collection: {
        source,
        slices: [
          { sort: "ID_DESC", pageSize: 2, maxPages: 1 },
          { sort: "POPULARITY_DESC", pageSize: 2, maxPages: 1 },
        ],
        hydrateBatch: async ids => hydrated(ids),
        providerRequestIntervalMs: 0,
      },
      identityRepository: identityRepository([1, 2, 3], calls),
      createdAt: fetchedAt,
    });

    assert.equal(result.preview.diagnostics.configuredWindows, "truncated-at-window");
    assert.equal(result.preview.diagnostics.truncatedSliceCount, 2);
    assert.equal(result.preview.snapshot.coverage.slices[0]?.hasMoreBeyondWindow, true);
    assert.equal(result.collectionDiagnostics.duplicateObservationCount, 1);
    assert.equal(result.collectionDiagnostics.uniqueDiscoveredIdCount, 3);
  });

  it("stops before identity resolution when discovery or hydration fails", async () => {
    const calls: string[] = [];
    await assert.rejects(
      () => previewBoundedProductionCatalogue({
        collection: {
          source: {
            async fetchPage() {
              calls.push("discover");
              return { status: "unavailable" as const, reason: "provider-error" as const };
            },
          },
          slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 1 }],
          providerRequestIntervalMs: 0,
        },
        identityRepository: identityRepository([], calls),
        createdAt: fetchedAt,
      }),
      (error: unknown) =>
        error instanceof ProductionCatalogueCollectionError &&
        error.stage === "discovery",
    );
    assert.deepEqual(calls, ["discover"]);
  });

  it("does not return a preview when identity resolution fails", async () => {
    const calls: string[] = [];
    await assert.rejects(
      () => previewBoundedProductionCatalogue({
        collection: {
          source: {
            async fetchPage(input: {
              readonly page: number;
              readonly perPage: number;
              readonly sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC";
            }) {
              return {
                status: "ok" as const,
                page: discoveryPage({ page: input.page, sort: input.sort, ids: [1, 2] }),
              };
            },
          },
          slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 1 }],
          hydrateBatch: async ids => hydrated(ids),
          providerRequestIntervalMs: 0,
        },
        identityRepository: {
          async readResolvedIdentities() {
            calls.push("read-identities");
            throw new Error("identity repository unavailable");
          },
        },
        createdAt: fetchedAt,
      }),
      /identity repository unavailable/,
    );
    assert.deepEqual(calls, ["read-identities"]);
  });
});
