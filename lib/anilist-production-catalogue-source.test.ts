import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AniListProductionCatalogueSource,
  buildAniListProductionCatalogueRequest,
  parseAniListProductionCataloguePage,
} from "./anilist-production-catalogue-source.ts";

const fetchedAt = "2026-12-15T12:00:00.000Z";

function media(id: number): Record<string, unknown> {
  return {
    id,
    idMal: null,
    title: { userPreferred: `Anime ${id}`, english: null, romaji: `Anime ${id}`, native: null },
    description: "A synopsis.",
    format: "TV",
    status: "FINISHED",
    season: "SPRING",
    seasonYear: 2024,
    startDate: { year: 2024, month: 4, day: 1 },
    endDate: { year: 2024, month: 6, day: 30 },
    episodes: 12,
    duration: 24,
    genres: ["Action"],
    tags: [],
    isAdult: false,
    relations: { edges: [] },
    siteUrl: `https://anilist.co/anime/${id}`,
    updatedAt: 1_700_000_000,
  };
}

function payload(records: readonly Record<string, unknown>[], input: {
  page?: number;
  perPage?: number;
  hasNextPage?: boolean;
} = {}) {
  return {
    data: {
      Page: {
        pageInfo: {
          currentPage: input.page ?? 1,
          perPage: input.perPage ?? 50,
          hasNextPage: input.hasNextPage ?? false,
        },
        media: records,
      },
    },
  };
}

function response(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

describe("AniList production catalogue page source", () => {
  it("builds a provider-specific paginated ANIME-only query without benchmark dependencies", () => {
    const request = buildAniListProductionCatalogueRequest({
      page: 2,
      perPage: 50,
      sort: "ID_DESC",
    });
    assert.equal(request.variables.page, 2);
    assert.equal(request.variables.perPage, 50);
    assert.deepEqual(request.variables.sort, ["ID_DESC"]);
    assert.match(request.query, /Page\(page: \$page, perPage: \$perPage\)/);
    assert.match(request.query, /media\(type: ANIME, isAdult: false, sort: \$sort\)/);
    assert.match(request.query, /relations \{ edges/);
    assert.doesNotMatch(request.query, /benchmarkEntityId|benchmarkEntity/);
  });

  it("rejects invalid page sizes and the provider's 5,000-record page-depth boundary", () => {
    assert.throws(() => buildAniListProductionCatalogueRequest({
      page: 1, perPage: 51, sort: "ID_DESC",
    }), /perPage/);
    assert.throws(() => buildAniListProductionCatalogueRequest({
      page: 101, perPage: 50, sort: "ID_DESC",
    }), /5,000/);
    assert.throws(() => buildAniListProductionCatalogueRequest({
      page: 0, perPage: 50, sort: "ID_DESC",
    }), /positive/);
  });

  it("maps a valid production page to provenance-bearing detail records", () => {
    const result = parseAniListProductionCataloguePage(payload([media(10), media(20)], {
      page: 1,
      perPage: 50,
      hasNextPage: true,
    }), {
      page: 1,
      perPage: 50,
      sort: "POPULARITY_DESC",
      fetchedAt,
    });

    assert.equal(result.records.length, 2);
    assert.equal(result.records[0].identity.anilistId, 10);
    assert.equal(result.records[0].identity.canonicalId, null);
    assert.equal(result.records[0].adult.value, false);
    assert.equal(result.records[0].titles.preferred.value, "Anime 10");
    assert.equal(result.records[0].synopsis.provenance.sourceField, "Media.description");
    assert.equal(result.hasNextPage, true);
    assert.equal(result.sort, "POPULARITY_DESC");
  });

  it("accepts the exact relation-title selection returned by the production GraphQL query", () => {
    const item = media(10);
    item.relations = {
      edges: [{
        relationType: "SEQUEL",
        node: { id: 20, format: "TV", title: { userPreferred: "Anime 20" } },
      }],
    };
    const result = parseAniListProductionCataloguePage(payload([item]), {
      page: 1, perPage: 50, sort: "ID_DESC", fetchedAt,
    });
    assert.equal(result.records[0].relations.value?.[0].id, 20);
    assert.equal(result.records[0].relations.value?.[0].title, "Anime 20");
  });

  it("rejects GraphQL errors even when the response includes partial data", () => {
    assert.throws(() => parseAniListProductionCataloguePage({
      ...payload([media(10)]),
      errors: [{ message: "Partial response" }],
    }, {
      page: 1, perPage: 50, sort: "ID_DESC", fetchedAt,
    }), /missing valid Page data/);
  });

  it("rejects duplicate IDs, malformed media and empty continuation pages", () => {
    const input = { page: 1, perPage: 50, sort: "ID_DESC" as const, fetchedAt };
    assert.throws(() => parseAniListProductionCataloguePage(payload([media(10), media(10)]), input), /duplicate AniList IDs/);
    assert.throws(() => parseAniListProductionCataloguePage(payload([{ ...media(10), id: 0 }]), input), /invalid media record/);
    assert.throws(() => parseAniListProductionCataloguePage(payload([], { hasNextPage: true }), input), /invalid record count/);
  });

  it("rejects mismatched page metadata and non-canonical timestamps", () => {
    assert.throws(() => parseAniListProductionCataloguePage(payload([media(10)], { page: 2 }), {
      page: 1, perPage: 50, sort: "ID_DESC", fetchedAt,
    }), /page metadata is invalid/);
    assert.throws(() => parseAniListProductionCataloguePage(payload([media(10)]), {
      page: 1, perPage: 50, sort: "ID_DESC", fetchedAt: "2026-12-15T12:00:00Z",
    }), /canonical ISO timestamp/);
  });

  it("retries network failures and then returns the validated page", async () => {
    let calls = 0;
    let now = Date.parse(fetchedAt);
    const source = new AniListProductionCatalogueSource({
      fetcher: async () => {
        calls += 1;
        if (calls === 1) throw new TypeError("network unavailable");
        return response(payload([media(10)]));
      },
      minimumRequestIntervalMs: 0,
      now: () => now,
      sleep: async milliseconds => { now += milliseconds; },
    });

    const result = await source.fetchPage({ page: 1, perPage: 50, sort: "ID_DESC" });
    assert.equal(result.status, "ok");
    if (result.status !== "ok") return;
    assert.equal(result.page.records[0].identity.anilistId, 10);
    assert.equal(calls, 2);
  });

  it("respects Retry-After and the minimum interval before retrying", async () => {
    let calls = 0;
    let now = Date.parse(fetchedAt);
    const sleeps: number[] = [];
    const source = new AniListProductionCatalogueSource({
      fetcher: async () => {
        calls += 1;
        if (calls === 1) {
          return response({ errors: [{ status: 429, message: "Too Many Requests." }] }, {
            status: 429,
            headers: { "retry-after": "2" },
          });
        }
        return response(payload([media(10)]), {
          headers: { "x-ratelimit-limit": "30", "x-ratelimit-remaining": "20", "x-ratelimit-reset": "1790000000" },
        });
      },
      minimumRequestIntervalMs: 2_100,
      now: () => now,
      sleep: async milliseconds => { sleeps.push(milliseconds); now += milliseconds; },
    });

    const result = await source.fetchPage({ page: 1, perPage: 50, sort: "ID_DESC" });
    assert.equal(result.status, "ok");
    assert.equal(calls, 2);
    assert.ok(sleeps.includes(2_000));
    assert.ok(sleeps.includes(100));
    if (result.status !== "ok") return;
    assert.equal(result.page.rateLimit.limit, 30);
    assert.equal(result.page.rateLimit.remaining, 20);
  });

  it("waits for the provider reset when a successful response exhausts the quota", async () => {
    let now = 1_790_000_000_000;
    let calls = 0;
    const sleeps: number[] = [];
    const source = new AniListProductionCatalogueSource({
      fetcher: async (_url, init) => {
        calls += 1;
        const request = JSON.parse(String(init?.body)) as { variables: { page: number } };
        const headers = request.variables.page === 1
          ? { "x-ratelimit-limit": "30", "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1790000005" }
          : { "x-ratelimit-limit": "30", "x-ratelimit-remaining": "29", "x-ratelimit-reset": "1790000060" };
        return response(payload([media(request.variables.page + 10)], {
          page: request.variables.page,
        }), { headers });
      },
      minimumRequestIntervalMs: 2_100,
      now: () => now,
      sleep: async milliseconds => { sleeps.push(milliseconds); now += milliseconds; },
    });

    await source.fetchPage({ page: 1, perPage: 50, sort: "ID_DESC" });
    await source.fetchPage({ page: 2, perPage: 50, sort: "ID_DESC" });
    assert.equal(calls, 2);
    assert.ok(sleeps.includes(5_000));
  });

  it("enforces request spacing across separate page calls", async () => {
    let now = 0;
    const sleeps: number[] = [];
    const source = new AniListProductionCatalogueSource({
      fetcher: async () => response(payload([media(10)])),
      minimumRequestIntervalMs: 2_100,
      now: () => now,
      sleep: async milliseconds => { sleeps.push(milliseconds); now += milliseconds; },
    });

    await source.fetchPage({ page: 1, perPage: 50, sort: "ID_DESC" });
    await source.fetchPage({ page: 2, perPage: 50, sort: "ID_DESC" });
    assert.deepEqual(sleeps, [2_100]);
  });

  it("serializes concurrent callers so the shared rate limit cannot be bypassed", async () => {
    let now = 0;
    let active = 0;
    let maximumActive = 0;
    const requestTimes: number[] = [];
    const sleeps: number[] = [];
    const source = new AniListProductionCatalogueSource({
      fetcher: async (_url, init) => {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        requestTimes.push(now);
        const request = JSON.parse(String(init?.body)) as { variables: { page: number } };
        await Promise.resolve();
        active -= 1;
        return response(payload([media(request.variables.page + 10)], { page: request.variables.page }));
      },
      minimumRequestIntervalMs: 2_100,
      now: () => now,
      sleep: async milliseconds => { sleeps.push(milliseconds); now += milliseconds; },
    });

    const [first, second] = await Promise.all([
      source.fetchPage({ page: 1, perPage: 50, sort: "ID_DESC" }),
      source.fetchPage({ page: 2, perPage: 50, sort: "ID_DESC" }),
    ]);
    assert.equal(first.status, "ok");
    assert.equal(second.status, "ok");
    assert.equal(maximumActive, 1);
    assert.deepEqual(requestTimes, [0, 2_100]);
    assert.deepEqual(sleeps, [2_100]);
  });

  it("fails closed after exhausting rate-limit retries", async () => {
    let calls = 0;
    let now = Date.parse(fetchedAt);
    const source = new AniListProductionCatalogueSource({
      fetcher: async () => {
        calls += 1;
        return response({ errors: [{ status: 429, message: "Too Many Requests." }] }, {
          status: 429,
          headers: { "retry-after": "1" },
        });
      },
      maxAttempts: 2,
      minimumRequestIntervalMs: 0,
      now: () => now,
      sleep: async milliseconds => { now += milliseconds; },
    });

    const result = await source.fetchPage({ page: 1, perPage: 50, sort: "ID_DESC" });
    assert.deepEqual(result, { status: "unavailable", reason: "rate-limited" });
    assert.equal(calls, 2);
  });
});
