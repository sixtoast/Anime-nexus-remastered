import test from "node:test";
import assert from "node:assert/strict";
import { getAnimeDetailsBatch, type CatalogueFact } from "./anime-catalogue.ts";

function fact<T>(value: T | null, sourceField: string): CatalogueFact<T> {
  return {
    value,
    provenance: {
      source: "anilist",
      sourceField,
      reliability: "provider-record",
      fetchedAt: "2026-12-11T00:00:00.000Z",
    },
  };
}

test("catalogue facts preserve missing values instead of converting them to false or zero", () => {
  assert.equal(fact<number>(null, "Media.episodes").value, null);
  assert.equal(fact<boolean>(null, "Media.isAdult").value, null);
});

test("catalogue provenance identifies the provider field and retrieval time", () => {
  const score = fact(82, "Media.averageScore");
  assert.deepEqual(score.provenance, {
    source: "anilist",
    sourceField: "Media.averageScore",
    reliability: "provider-record",
    fetchedAt: "2026-12-11T00:00:00.000Z",
  });
});


const fetchedAt = "2026-12-15T12:00:00.000Z";
function media(id: number): Record<string, unknown> {
  return {
    id,
    idMal: null,
    title: { userPreferred: `Anime ${id}`, english: null, romaji: null, native: null },
    description: "A provider synopsis.",
    format: "TV",
    status: "FINISHED",
    season: "SPRING",
    seasonYear: 2024,
    startDate: { year: 2024, month: 1, day: 1 },
    endDate: null,
    episodes: 12,
    duration: 24,
    genres: ["Action"],
    tags: [{
      id: 100 + id, name: "Action", category: null, rank: 80,
      isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false,
    }],
    studios: { nodes: [{ name: "Studio" }, null] },
    averageScore: 80,
    meanScore: 80,
    popularity: 1000,
    favourites: 10,
    isAdult: false,
    coverImage: { color: "#123456" },
    trailer: null,
    relations: { edges: [{ relationType: "SEQUEL", node: null }] },
    recommendations: { nodes: [{ rating: 80, mediaRecommendation: null }] },
    siteUrl: `https://anilist.co/anime/${id}`,
    updatedAt: 1_700_000_000,
  };
}
function page(records: readonly Record<string, unknown>[], hasNextPage = false): Response {
  return new Response(JSON.stringify({
    data: { Page: { pageInfo: { hasNextPage }, media: records } },
  }), { status: 200, headers: { "content-type": "application/json" } });
}
const fixedNow = () => new Date(fetchedAt);

test("batch hydration validates exact IDs and returns records in requested order", async () => {
  const calls: Array<{ query: string; variables: { ids: number[]; perPage: number } }> = [];
  const result = await getAnimeDetailsBatch([2, 1], {
    fetcher: async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      calls.push(body);
      return page([media(1), media(2)]);
    },
    now: fixedNow,
    sleep: async () => undefined,
    requestDelayMs: 0,
  });

  assert.equal(result.status, "ok");
  if (result.status !== "ok") return;
  assert.deepEqual(result.records.map(record => record.identity.anilistId), [2, 1]);
  assert.equal(result.records[0].adult.value, false);
  assert.equal(result.records[0].tags.value?.[0].category, null);
  assert.equal(result.records[0].tags.value?.[0].isAdult, false);
  assert.deepEqual(result.records[0].studios.value, ["Studio"]);
  assert.deepEqual(calls[0].variables, { ids: [2, 1], perPage: 2 });
  assert.match(calls[0].query, /media\(id_in: \$ids, type: ANIME\)/);
});

test("batch hydration chunks at 50 IDs and keeps provider calls sequential", async () => {
  const sizes: number[] = [];
  const delays: number[] = [];
  const result = await getAnimeDetailsBatch(
    Array.from({ length: 51 }, (_, index) => index + 1),
    {
      fetcher: async (_input, init) => {
        const body = JSON.parse(String(init?.body));
        sizes.push(body.variables.ids.length);
        return page(body.variables.ids.slice().reverse().map((id: number) => media(id)));
      },
      now: fixedNow,
      sleep: async milliseconds => { delays.push(milliseconds); },
      requestDelayMs: 2_100,
    },
  );

  assert.equal(result.status, "ok");
  if (result.status !== "ok") return;
  assert.deepEqual(sizes, [50, 1]);
  assert.deepEqual(delays, [2_100]);
  assert.equal(result.records.length, 51);
  assert.equal(result.records[50].identity.anilistId, 51);
});

test("batch hydration fails closed with explicit missing IDs", async () => {
  const result = await getAnimeDetailsBatch([1, 2], {
    fetcher: async () => page([media(1)]),
    now: fixedNow,
    sleep: async () => undefined,
    requestDelayMs: 0,
  });
  assert.deepEqual(result, { status: "not-found", missingIds: [2] });
});

test("batch hydration rejects malformed nested metadata and partial GraphQL errors", async () => {
  const malformed = media(1);
  malformed.tags = [{ id: 1, name: "Action", category: "theme", rank: "high" }];
  const badShape = await getAnimeDetailsBatch([1], {
    fetcher: async () => page([malformed]),
    now: fixedNow,
    sleep: async () => undefined,
    requestDelayMs: 0,
  });
  assert.deepEqual(badShape, { status: "unavailable", reason: "invalid-response" });

  const graphQLError = await getAnimeDetailsBatch([1], {
    fetcher: async () => new Response(JSON.stringify({
      data: { Page: { pageInfo: { hasNextPage: false }, media: [media(1)] } },
      errors: [{ message: "partial data is not trusted" }],
    }), { status: 200 }),
    now: fixedNow,
    sleep: async () => undefined,
    requestDelayMs: 0,
  });
  assert.deepEqual(graphQLError, { status: "unavailable", reason: "invalid-response" });
});

test("batch hydration retries 429 using Retry-After and then succeeds", async () => {
  let attempts = 0;
  const delays: number[] = [];
  const result = await getAnimeDetailsBatch([1], {
    fetcher: async () => {
      attempts += 1;
      return attempts === 1
        ? new Response("rate limited", { status: 429, headers: { "retry-after": "3" } })
        : page([media(1)]);
    },
    now: fixedNow,
    sleep: async milliseconds => { delays.push(milliseconds); },
    requestDelayMs: 0,
  });
  assert.equal(result.status, "ok");
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [3_000]);
});

test("batch hydration rejects invalid and duplicate requested IDs before network access", async () => {
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return page([]);
  };
  await assert.rejects(getAnimeDetailsBatch([1, 1], { fetcher }), /1–500 unique positive AniList IDs/);
  await assert.rejects(getAnimeDetailsBatch([0], { fetcher }), /1–500 unique positive AniList IDs/);
  await assert.rejects(getAnimeDetailsBatch([], { fetcher }), /1–500 unique positive AniList IDs/);
  await assert.rejects(getAnimeDetailsBatch(Array.from({ length: 501 }, (_, index) => index + 1), { fetcher }), /1–500 unique positive AniList IDs/);
  assert.equal(calls, 0);
});

test("batch hydration rejects unexpected IDs and incomplete pagination", async () => {
  const unexpected = await getAnimeDetailsBatch([1], {
    fetcher: async () => page([media(2)]),
    now: fixedNow,
    sleep: async () => undefined,
    requestDelayMs: 0,
  });
  assert.deepEqual(unexpected, { status: "unavailable", reason: "invalid-response" });

  const incomplete = await getAnimeDetailsBatch([1], {
    fetcher: async () => page([media(1)], true),
    now: fixedNow,
    sleep: async () => undefined,
    requestDelayMs: 0,
  });
  assert.deepEqual(incomplete, { status: "unavailable", reason: "invalid-response" });
});
