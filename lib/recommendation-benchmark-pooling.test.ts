import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";
import { buildBlindRecommendationBenchmarkPool } from "./recommendation-benchmark-pooling.ts";

function media(id: number): AniListBenchmarkMedia {
  return { id, idMal: null, title: { userPreferred: `Title ${id}` }, format: "TV",
    status: "FINISHED", season: null, seasonYear: null, startDate: null, episodes: 12, duration: 24,
    genres: ["Action"], averageScore: 80, popularity: 100, favourites: 10, isAdult: false, tags: [],
    relations: { edges: [] }, siteUrl: `https://anilist.co/anime/${id}`, updatedAt: 1 };
}
const snapshot = createAniListBenchmarkSnapshot({
  capturedAt: "2026-12-13T12:00:00.000Z", pagesPerSliceLimit: 1,
  slices: [{ id: "popular", sort: "POPULARITY_DESC", perPage: 50, pagesRequested: 1,
    pagesFetched: 1, hasNextPage: false, records: Array.from({ length: 10 }, (_, index) => media(index + 1)) }],
});
const ids = snapshot.items.map(item => item.benchmarkEntityId);
const input = {
  queryId: "mood-comedy-01",
  catalogueEntityIds: ids,
  candidatesBySource: {
    lexical: [ids[0], ids[1]],
    "item-neighbour": [ids[1], ids[2]],
    "baseline-popular": [ids[3]],
  },
  randomControlCount: 2,
  randomSeed: "benchmark-seed-v1",
} as const;

describe("blind recommendation benchmark pooling", () => {
  it("builds a deduplicated union with source provenance kept in a sidecar", () => {
    const result = buildBlindRecommendationBenchmarkPool(input);
    assert.equal(result.pool.candidateEntityIds.length, 6);
    assert.equal(result.diagnostics.uniquePooledCandidateCount, 6);
    assert.equal(result.diagnostics.randomControlCount, 2);\n    assert.equal(result.diagnostics.randomSeed, input.randomSeed);
    assert.deepEqual(result.provenance.find(item => item.candidateEntityId === ids[1])?.sources,
      ["item-neighbour", "lexical"]);
    assert.equal(result.pool.blindReview, true);
    assert.equal(Object.hasOwn(result.pool, "provenance"), false);
    assert.equal(Object.hasOwn(result.pool, "sourceCandidateCounts"), false);
  });

  it("uses the seed for reproducible control sampling and blinded ordering", () => {
    const first = buildBlindRecommendationBenchmarkPool(input);
    const second = buildBlindRecommendationBenchmarkPool(input);
    assert.deepEqual(first.pool, second.pool);
    assert.deepEqual(first.provenance, second.provenance);
    const otherSeed = buildBlindRecommendationBenchmarkPool({ ...input, randomSeed: "another-seed" });
    assert.notDeepEqual(first.pool.candidateEntityIds, otherSeed.pool.candidateEntityIds);
  });

  it("rejects duplicate source IDs and candidates outside the frozen catalogue", () => {
    assert.throws(() => buildBlindRecommendationBenchmarkPool({
      ...input, candidatesBySource: { lexical: [ids[0], ids[0]] },
    }), /must be unique/);
    const outsider = "anime:benchmark-outsider-0001" as typeof ids[number];
    assert.throws(() => buildBlindRecommendationBenchmarkPool({
      ...input, candidatesBySource: { lexical: [outsider] }, randomControlCount: 0,
    }), /outside the frozen catalogue/);
  });

  it("does not silently truncate or oversample the random control set", () => {
    assert.throws(() => buildBlindRecommendationBenchmarkPool({
      ...input, randomControlCount: 20,
    }), /exceeds/);
  });

  it("rejects unknown source channels", () => {
    const invalid = { ...input, candidatesBySource: { unknown: [ids[0]] } } as unknown as typeof input;
    assert.throws(() => buildBlindRecommendationBenchmarkPool(invalid), /Unknown benchmark pooling source/);
  });

  it("rejects empty pools, missing seeds and duplicate catalogue IDs", () => {
    assert.throws(() => buildBlindRecommendationBenchmarkPool({
      ...input, candidatesBySource: {}, randomControlCount: 0,
    }), /cannot be empty/);
    assert.throws(() => buildBlindRecommendationBenchmarkPool({ ...input, randomSeed: " " }), /random seed/);
    assert.throws(() => buildBlindRecommendationBenchmarkPool({
      ...input, catalogueEntityIds: [ids[0], ids[0]],
    }), /Catalogue entity IDs must be unique/);
  });
});
