import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import type { AniListProductionCataloguePage } from "./anilist-production-catalogue-source.ts";
import type { AnimeCatalogueBatchResult } from "./anime-catalogue-batch.ts";
import {
  collectBoundedProductionCatalogue,
  ProductionCatalogueCollectionError,
} from "./production-catalogue-collection.ts";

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
      providerIdentifiers: [],
      mappingEvidence: [],
      mappingStatus: "provider-only",
    },
    titles: { preferred: fact(`Anime ${id}`), english: fact(null), romaji: fact(null), native: fact(null) },
    synopsis: fact("A synopsis."),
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

function page(input: {
  page: number;
  sort: AniListProductionCataloguePage["sort"];
  ids: readonly number[];
  hasNextPage?: boolean;
  perPage?: number;
}): AniListProductionCataloguePage {
  return {
    page: input.page,
    perPage: input.perPage ?? 2,
    sort: input.sort,
    hasNextPage: input.hasNextPage ?? false,
    records: input.ids.map(record),
    rateLimit: { limit: 30, remaining: 20, resetAt: null },
  };
}

function okBatch(ids: readonly number[]): AnimeCatalogueBatchResult {
  return {
    status: "ok",
    requestedIds: [...ids],
    records: ids.map(record),
    fetchedAt,
  };
}

describe("bounded production catalogue collection", () => {
  it("fetches sorted slices sequentially, deduplicates observations and hydrates exact IDs", async () => {
    const requests: Array<{ page: number; sort: string }> = [];
    const hydrationCalls: number[][] = [];
    const source = {
      async fetchPage(input: { page: number; perPage: number; sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC" }) {
        requests.push({ page: input.page, sort: input.sort });
        if (input.sort === "ID_DESC" && input.page === 1) {
          return { status: "ok" as const, page: page({ page: 1, sort: input.sort, ids: [10, 20], hasNextPage: true }) };
        }
        if (input.sort === "ID_DESC") {
          return { status: "ok" as const, page: page({ page: 2, sort: input.sort, ids: [30] }) };
        }
        return { status: "ok" as const, page: page({ page: 1, sort: input.sort, ids: [20, 40] }) };
      },
    };
    const result = await collectBoundedProductionCatalogue({
      source,
      slices: [
        { sort: "POPULARITY_DESC", pageSize: 2, maxPages: 2 },
        { sort: "ID_DESC", pageSize: 2, maxPages: 2 },
      ],
      hydrateBatch: async ids => {
        hydrationCalls.push([...ids]);
        return okBatch(ids);
      },
      providerRequestIntervalMs: 0,
    });

    assert.deepEqual(requests, [
      { page: 1, sort: "ID_DESC" },
      { page: 2, sort: "ID_DESC" },
      { page: 1, sort: "POPULARITY_DESC" },
    ]);
    assert.deepEqual(hydrationCalls, [[10, 20, 30, 40]]);
    assert.deepEqual(result.records.map(item => item.identity.anilistId), [10, 20, 30, 40]);
    assert.deepEqual(result.coverage, {
      provider: "anilist",
      scope: "bounded-discovery-cohort",
      slices: [
        { sort: "ID_DESC", pageSize: 2, maxPages: 2, pagesFetched: 2, recordObservations: 3, hasMoreBeyondWindow: false },
        { sort: "POPULARITY_DESC", pageSize: 2, maxPages: 2, pagesFetched: 1, recordObservations: 2, hasMoreBeyondWindow: false },
      ],
      sourceRecordCount: 5,
      uniqueRecordCount: 4,
      duplicateObservationCount: 1,
    });
    assert.equal(result.diagnostics.hydratedRecordCount, 4);
  });

  it("records a full configured window as bounded when more provider pages remain", async () => {
    const source = {
      async fetchPage(input: { page: number; perPage: number; sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC" }) {
        return {
          status: "ok" as const,
          page: page({
            page: input.page,
            sort: input.sort,
            ids: [1, 2],
            hasNextPage: true,
          }),
        };
      },
    };
    const result = await collectBoundedProductionCatalogue({
      source,
      slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 1 }],
      hydrateBatch: async ids => okBatch(ids),
      providerRequestIntervalMs: 0,
    });
    assert.equal(result.coverage.slices[0].hasMoreBeyondWindow, true);
    assert.equal(result.coverage.slices[0].pagesFetched, 1);
    assert.equal(result.coverage.scope, "bounded-discovery-cohort");
  });

  it("rejects a short page that claims more results, because the coverage manifest cannot reconcile it", async () => {
    const source = {
      async fetchPage(input: { page: number; perPage: number; sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC" }) {
        return {
          status: "ok" as const,
          page: page({ page: input.page, sort: input.sort, ids: [1], hasNextPage: true }),
        };
      },
    };
    await assert.rejects(
      collectBoundedProductionCatalogue({
        source,
        slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 1 }],
        hydrateBatch: async ids => okBatch(ids),
        providerRequestIntervalMs: 0,
      }),
      error => error instanceof ProductionCatalogueCollectionError &&
        error.stage === "discovery",
    );
  });

  it("aborts on an unavailable page without attempting hydration", async () => {
    let hydrationCalls = 0;
    const source = {
      async fetchPage() {
        return { status: "unavailable" as const, reason: "rate-limited" as const };
      },
    };
    await assert.rejects(
      collectBoundedProductionCatalogue({
        source,
        slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 2 }],
        hydrateBatch: async ids => {
          hydrationCalls += 1;
          return okBatch(ids);
        },
        providerRequestIntervalMs: 0,
      }),
      error => error instanceof ProductionCatalogueCollectionError &&
        error.stage === "discovery" && error.page === 1,
    );
    assert.equal(hydrationCalls, 0);
  });

  it("aborts when exact hydration reports missing IDs", async () => {
    const source = {
      async fetchPage(input: { page: number; perPage: number; sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC" }) {
        return { status: "ok" as const, page: page({ page: 1, sort: input.sort, ids: [1, 2] }) };
      },
    };
    await assert.rejects(
      collectBoundedProductionCatalogue({
        source,
        slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 1 }],
        hydrateBatch: async () => ({ status: "not-found", missingIds: [2] }),
        providerRequestIntervalMs: 0,
      }),
      error => error instanceof ProductionCatalogueCollectionError &&
        error.stage === "hydration" && error.missingIds?.[0] === 2,
    );
  });

  it("rejects reordered or unexpected hydrated IDs", async () => {
    const source = {
      async fetchPage(input: { page: number; perPage: number; sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC" }) {
        return { status: "ok" as const, page: page({ page: 1, sort: input.sort, ids: [1, 2] }) };
      },
    };
    await assert.rejects(
      collectBoundedProductionCatalogue({
        source,
        slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 1 }],
        hydrateBatch: async () => okBatch([2, 1]),
        providerRequestIntervalMs: 0,
      }),
      /requested ID list and record count|unexpected, reordered or duplicate/,
    );
  });

  it("splits exact hydration into bounded 500-ID calls and paces each call", async () => {
    const ids = Array.from({ length: 501 }, (_, index) => index + 1);
    const sleeps: number[] = [];
    const calls: number[][] = [];
    const source = {
      async fetchPage(input: { page: number; perPage: number; sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC" }) {
        const start = (input.page - 1) * input.perPage;
        return {
          status: "ok" as const,
          page: page({
            page: input.page,
            perPage: input.perPage,
            sort: input.sort,
            ids: ids.slice(start, start + input.perPage),
            hasNextPage: input.page < 11,
          }),
        };
      },
    };
    const result = await collectBoundedProductionCatalogue({
      source,
      slices: [{ sort: "ID_DESC", pageSize: 50, maxPages: 11 }],
      hydrateBatch: async batchIds => {
        calls.push([...batchIds]);
        return okBatch(batchIds);
      },
      providerRequestIntervalMs: 5,
      sleep: async milliseconds => { sleeps.push(milliseconds); },
    });
    assert.deepEqual(calls.map(batch => batch.length), [500, 1]);
    assert.deepEqual(sleeps, [5, 5]);
    assert.equal(result.records.length, 501);
    assert.equal(result.coverage.slices[0].pagesFetched, 11);
  });

  it("rejects duplicate slice definitions and invalid AniList page bounds", async () => {
    const source = { async fetchPage() { throw new Error("should not be called"); } };
    await assert.rejects(
      collectBoundedProductionCatalogue({
        source,
        slices: [
          { sort: "ID_DESC", pageSize: 50, maxPages: 10 },
          { sort: "ID_DESC", pageSize: 50, maxPages: 10 },
        ],
      }),
      /unique supported AniList sorts/,
    );
    await assert.rejects(
      collectBoundedProductionCatalogue({
        source,
        slices: [{ sort: "ID_DESC", pageSize: 50, maxPages: 101 }],
      }),
      /Invalid bounded window/,
    );
  });

  it("honours the provider reset header before switching from discovery to exact hydration", async () => {
    const sleeps: number[] = [];
    const source = {
      async fetchPage(input: { page: number; perPage: number; sort: "ID_DESC" | "POPULARITY_DESC" | "SCORE_DESC" }) {
        return {
          status: "ok" as const,
          page: {
            ...page({ page: input.page, sort: input.sort, ids: [1] }),
            rateLimit: { limit: 30, remaining: 0, resetAt: 10 },
          },
        };
      },
    };
    await collectBoundedProductionCatalogue({
      source,
      slices: [{ sort: "ID_DESC", pageSize: 2, maxPages: 1 }],
      hydrateBatch: async ids => okBatch(ids),
      providerRequestIntervalMs: 2_100,
      now: () => 1_000,
      sleep: async milliseconds => { sleeps.push(milliseconds); },
    });
    assert.deepEqual(sleeps, [9_000]);
  });

});
