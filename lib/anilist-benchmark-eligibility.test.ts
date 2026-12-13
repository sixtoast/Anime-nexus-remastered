import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";
import { createAniListBenchmarkEligibilityMetadata } from "./anilist-benchmark-eligibility.ts";
import { hydrateCandidateEligibilityMetadata } from "./eligibility-metadata.ts";

function media(id: number, overrides: Partial<AniListBenchmarkMedia> = {}): AniListBenchmarkMedia {
  return {
    id, idMal: null, title: { userPreferred: `Title ${id}` }, format: "TV", status: "FINISHED",
    season: "WINTER", seasonYear: 2020, episodes: 12, duration: 24, genres: ["Action"],
    averageScore: 80, popularity: 100, favourites: 10, isAdult: false, tags: [],
    relations: { edges: [] }, siteUrl: `https://anilist.co/anime/${id}`, updatedAt: 1,
    ...overrides,
  };
}
function snapshot(records: readonly AniListBenchmarkMedia[] = [media(1)]) {
  return createAniListBenchmarkSnapshot({
    capturedAt: "2026-12-13T12:00:00.000Z", pagesPerSliceLimit: 1,
    slices: [{ id: "popular", sort: "POPULARITY_DESC", perPage: 50, pagesRequested: 1, pagesFetched: 1, hasNextPage: false, records }],
  });
}
const now = "2026-12-13T12:30:00.000Z";

describe("AniList benchmark eligibility adapter", () => {
  it("maps only directly supported catalogue facts with field-level provenance", () => {
    const catalogue = snapshot();
    const records = createAniListBenchmarkEligibilityMetadata({ snapshot: catalogue, now, maximumAgeMs: 60 * 60 * 1000 });
    const item = catalogue.items[0];
    const hydrated = hydrateCandidateEligibilityMetadata({
      candidateIds: [item.benchmarkEntityId], recordsById: records,
      catalogueSnapshotId: catalogue.snapshotId, now,
    });
    assert.deepEqual(hydrated.factsById.get(item.benchmarkEntityId), {
      format: "TV", episodes: 12, episodeDurationMinutes: 24, totalRuntimeMinutes: null,
      releaseYear: null, audioLanguages: null, hasDub: null, contentTags: null, availability: null,
    });
    assert.equal(hydrated.diagnostics.currentFieldCount, 3);
    assert.equal(records.get(item.benchmarkEntityId)?.provenance.format?.sourceField, "Media.format");
    assert.equal(records.get(item.benchmarkEntityId)?.provenance.episodes?.sourceRef, item.sourceUrl);
  });

  it("does not infer exact release year from seasonYear or content safety from descriptive tags", () => {
    const catalogue = snapshot([media(2, { genres: ["Horror"], tags: [{
      id: 1, name: "Violence", category: "Theme", rank: 90,
      isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false,
    }] })]);
    const records = createAniListBenchmarkEligibilityMetadata({ snapshot: catalogue, now, maximumAgeMs: 60 * 60 * 1000 });
    const facts = records.get(catalogue.items[0].benchmarkEntityId)?.facts;
    assert.equal(facts?.releaseYear, null);
    assert.equal(facts?.contentTags, null);
    assert.equal(facts?.hasDub, null);
    assert.equal(facts?.availability, null);
  });

  it("leaves unsupported and invalid numeric fields unknown", () => {
    const catalogue = snapshot([media(3, { format: "NOVEL", episodes: 0, duration: -1 })]);
    const records = createAniListBenchmarkEligibilityMetadata({ snapshot: catalogue, now, maximumAgeMs: 60 * 60 * 1000 });
    const record = records.get(catalogue.items[0].benchmarkEntityId)!;
    assert.equal(record.facts.format, null);
    assert.equal(record.facts.episodes, null);
    assert.equal(record.facts.episodeDurationMinutes, null);
    assert.deepEqual(record.provenance, {});
  });

  it("marks old snapshot facts stale using the caller-supplied freshness policy", () => {
    const catalogue = snapshot();
    const records = createAniListBenchmarkEligibilityMetadata({ snapshot: catalogue, now, maximumAgeMs: 1 });
    const item = catalogue.items[0];
    const hydrated = hydrateCandidateEligibilityMetadata({
      candidateIds: [item.benchmarkEntityId], recordsById: records,
      catalogueSnapshotId: catalogue.snapshotId, now,
    });
    assert.equal(hydrated.factsById.get(item.benchmarkEntityId)?.format, null);
    assert.equal(hydrated.diagnostics.staleFieldCount, 3);
    assert.equal(hydrated.diagnostics.unknownFieldCount, 6);
  });

  it("rejects invalid freshness policies and times before the snapshot", () => {
    const catalogue = snapshot();
    assert.throws(() => createAniListBenchmarkEligibilityMetadata({ snapshot: catalogue, now, maximumAgeMs: 0 }), /maximumAgeMs/);
    assert.throws(() => createAniListBenchmarkEligibilityMetadata({
      snapshot: catalogue, now: "2026-12-13T11:59:59.000Z", maximumAgeMs: 60_000,
    }), /precede/);
  });
});
