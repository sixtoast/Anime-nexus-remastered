import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";
import { createRecommendationBenchmarkReviewPacket } from "./recommendation-benchmark-packet.ts";

function media(id: number): AniListBenchmarkMedia {
  return { id, idMal: null, title: { userPreferred: `Title ${id}`, english: `English ${id}` },
    format: "TV", status: "FINISHED", season: "SPRING", seasonYear: 2024, startDate: { year: 2024 },
    episodes: 12, duration: 24, genres: ["Action"], averageScore: 98, popularity: 9999,
    favourites: 500, isAdult: false, tags: [], relations: { edges: [] },
    siteUrl: `https://anilist.co/anime/${id}`, updatedAt: 1 };
}
const snapshot = createAniListBenchmarkSnapshot({
  capturedAt: "2026-12-13T12:00:00.000Z", pagesPerSliceLimit: 1,
  slices: [{ id: "popular", sort: "POPULARITY_DESC", perPage: 50, pagesRequested: 1,
    pagesFetched: 1, hasNextPage: false, records: Array.from({ length: 8 }, (_, index) => media(index + 1)) }],
});
const ids = snapshot.items.map(item => item.benchmarkEntityId);
const query = {
  queryId: "similar-01", task: "similar_to_title" as const,
  intentText: "Find anime similar to this title with strong character chemistry.",
  asOfDate: snapshot.asOfDate, anchorEntityIds: [ids[0]], sliceLabels: ["similarity"],
};
const input = {
  benchmarkId: "benchmark-v1", createdAt: "2026-12-13T13:00:00.000Z", query, snapshot,
  candidatesBySource: { lexical: [ids[1], ids[2]], "item-neighbour": [ids[2], ids[3]] },
  randomControlCount: 2, randomSeed: "review-packet-v1",
} as const;

describe("recommendation benchmark reviewer packet", () => {
  it("creates reviewer-safe candidate details without retrieval signals", () => {
    const result = createRecommendationBenchmarkReviewPacket(input);
    assert.equal(result.reviewerPacket.blindReview, true);
    assert.equal(result.reviewerPacket.candidates.length, 5);
    assert.equal(result.reviewerPacket.anchors[0].candidateEntityId, ids[0]);
    const candidate = result.reviewerPacket.candidates[0] as unknown as Record<string, unknown>;
    for (const forbidden of ["score", "popularity", "favourites", "source", "provenance", "retrievalOrder", "channel"]) {
      assert.equal(Object.hasOwn(candidate, forbidden), false);
    }
  });
  it("keeps source provenance and seed only in the private sidecar", () => {
    const result = createRecommendationBenchmarkReviewPacket(input);
    assert.equal(result.privateSidecar.randomSeed, input.randomSeed);
    assert.ok(result.privateSidecar.provenance.some(item => item.sources.includes("lexical") && item.sources.includes("item-neighbour")));
    assert.equal(Object.hasOwn(result.reviewerPacket, "privateSidecar"), false);
    assert.equal(Object.hasOwn(result.annotationTemplate.candidatePools[0], "provenance"), false);
  });
  it("produces an empty annotation template tied to the exact snapshot", () => {
    const result = createRecommendationBenchmarkReviewPacket(input);
    assert.equal(result.annotationTemplate.catalogueSnapshotId, snapshot.snapshotId);
    assert.equal(result.annotationTemplate.ratings.length, 0);
    assert.equal(result.annotationTemplate.candidatePools[0].blindReview, true);
  });
  it("rejects anchors outside the snapshot and unsafe benchmark IDs", () => {
    const outsider = "anime:benchmark-outsider-0001" as typeof ids[number];
    assert.throws(() => createRecommendationBenchmarkReviewPacket({
      ...input, query: { ...query, anchorEntityIds: [outsider] },
    }), /anchor is absent/);
    assert.throws(() => createRecommendationBenchmarkReviewPacket({
      ...input, benchmarkId: "../private",
    }), /safe/);
  });
});
