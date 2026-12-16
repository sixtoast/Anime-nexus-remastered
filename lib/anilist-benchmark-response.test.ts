import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertExactAniListIdSet, parseAniListPagePayload } from "./anilist-benchmark-response.ts";

function validMedia() {
  return {
    id: 1, idMal: null,
    title: { userPreferred: "Example", english: null, romaji: "Example", native: null },
    description: "Example synopsis",
    format: "TV", status: "FINISHED", season: null, seasonYear: null, startDate: { year: 2024 },
    episodes: 12, duration: 24, genres: ["Action"], averageScore: 80, popularity: 100,
    favourites: 10, isAdult: false,
    tags: [{ id: 1, name: "Found Family", category: null, rank: null, isGeneralSpoiler: null, isMediaSpoiler: false, isAdult: false }],
    relations: { edges: [{ relationType: "SEQUEL", node: { id: 2 } }] },
    siteUrl: "https://anilist.co/anime/1", updatedAt: 123,
  };
}
function payload(media: unknown[] = [validMedia()]) {
  return { data: { Page: { pageInfo: { currentPage: 1, hasNextPage: false }, media } } };
}

describe("AniList GraphQL page response validation", () => {
  it("accepts valid records and documented nullable metadata", () => {
    const parsed = parseAniListPagePayload(payload(), 1);
    assert.equal(parsed.media.length, 1);
    assert.equal(parsed.media[0].tags?.[0]?.rank, null);
    assert.equal(parsed.media[0].tags?.[0]?.isGeneralSpoiler, null);
  });

  it("accepts nullable list entries and nullable relation targets without inventing metadata", () => {
    const base = validMedia();
    const media = {
      ...base,
      genres: ["Action", null],
      tags: [null, ...base.tags],
      relations: { edges: [null, { relationType: null, node: null }] },
    };
    const parsed = parseAniListPagePayload(payload([media]), 1);
    assert.deepEqual(parsed.media[0].genres, ["Action", null]);
    assert.equal(parsed.media[0].tags?.length, 2);
  });

  it("rejects a response with GraphQL errors even when data is present", () => {
    assert.throws(
      () => parseAniListPagePayload({ ...payload(), errors: [{ message: "partial result" }] }, 1),
      /AniList GraphQL error/,
    );
  });

  it("rejects missing selected fields rather than silently casting them", () => {
    const media = validMedia() as Record<string, unknown>;
    delete media.isAdult;
    assert.throws(() => parseAniListPagePayload(payload([media]), 1), /isAdult/);
    const missingDescription = validMedia() as Record<string, unknown>;
    delete missingDescription.description;
    assert.throws(() => parseAniListPagePayload(payload([missingDescription]), 1), /description/);
  });

  it("rejects malformed nested tag safety metadata", () => {
    const media = validMedia();
    media.tags[0].isAdult = "false" as unknown as boolean;
    assert.throws(() => parseAniListPagePayload(payload([media]), 1), /tags\[0\].isAdult/);
  });

  it("rejects malformed relations and media field types", () => {
    const media = validMedia();
    media.relations.edges[0].node.id = "2" as unknown as number;
    assert.throws(() => parseAniListPagePayload(payload([media]), 1), /relations.edges\[0\].node.id/);
    const invalidGenres = { ...validMedia(), genres: ["Action", 3] };
    assert.throws(() => parseAniListPagePayload(payload([invalidGenres]), 1), /genres/);
  });

  it("rejects oversized, empty-continuation and duplicate-ID pages", () => {
    const oversized = [validMedia(), { ...validMedia(), id: 2 }];
    assert.throws(() => parseAniListPagePayload(payload(oversized), 1, 1), /more media records than the requested page size/);
    assert.throws(() => parseAniListPagePayload({
      data: { Page: { pageInfo: { currentPage: 1, hasNextPage: true }, media: [] } },
    }, 1), /without returning any media records/);
    assert.throws(() => parseAniListPagePayload(payload([validMedia(), validMedia()]), 1), /duplicate media ID/);
  });

  it("rejects page-size requests outside AniList's documented bounds", () => {
    assert.throws(() => parseAniListPagePayload(payload(), 1, 51), /requestedPerPage must be an integer from 1 to 50/);
  });

  it("requires exact requested IDs with no missing, extra or duplicate records", () => {
    const first = validMedia();
    const second = { ...validMedia(), id: 2 };
    const parsed = parseAniListPagePayload(payload([first, second]), 1);
    assert.doesNotThrow(() => assertExactAniListIdSet(parsed.media, [1, 2]));
    const providerPagination = parseAniListPagePayload({
      data: { Page: { pageInfo: { currentPage: 1, hasNextPage: true }, media: [first, second] } },
    }, 1);
    assert.equal(providerPagination.pageInfo.hasNextPage, true);
    assert.doesNotThrow(() => assertExactAniListIdSet(providerPagination.media, [1, 2]));
    assert.throws(() => assertExactAniListIdSet(parsed.media, [1, 3]), /did not match the requested set/);
    assert.throws(() => assertExactAniListIdSet([parsed.media[0]!], [1, 2]), /missing IDs: 2/);
    assert.throws(() => assertExactAniListIdSet([parsed.media[0]!, parsed.media[0]!], [1, 2]), /duplicate records/);
    assert.throws(() => assertExactAniListIdSet(parsed.media, [1]), /did not match the requested set/);
    assert.throws(() => assertExactAniListIdSet(parsed.media, [1, 1]), /unique positive safe integers/);
  });

  it("rejects wrong page numbers and missing pagination metadata", () => {
    assert.throws(() => parseAniListPagePayload(payload(), 2), /pagination metadata/);
    assert.throws(() => parseAniListPagePayload({ data: { Page: { media: [] } } }, 1), /pageInfo/);
  });
});
