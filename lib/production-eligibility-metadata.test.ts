import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import { mapAniListMediaRecord, type AniListMedia } from "./anime-catalogue.ts";
import { buildProductionEligibilityMetadata } from "./production-eligibility-metadata.ts";

const capturedAt = "2026-12-16T10:00:00.000Z";
const fetchedAt = "2026-12-16T09:00:00.000Z";
const idA = createCanonicalAnimeId("01JELIGIBILITY0001");
const idB = createCanonicalAnimeId("01JELIGIBILITY0002");

function record(overrides: Partial<AniListMedia> = {}, at = fetchedAt) {
  const media: AniListMedia = {
    id: 101, idMal: null, format: "TV", status: "FINISHED", episodes: 12, duration: 24,
    seasonYear: 2024, startDate: { year: 2023, month: 4, day: 2 },
    isAdult: false, ...overrides,
  };
  return mapAniListMediaRecord(media, at);
}

function build(records = [record()], identities = new Map([[101, idA]])) {
  return buildProductionEligibilityMetadata({
    records, canonicalIdByAniListId: identities,
    catalogueSnapshotId: "catalogue-generation-123", capturedAt,
  });
}

describe("production eligibility metadata adapter", () => {
  it("maps only explicit AniList eligibility facts with exact source provenance", () => {
    const result = build();
    const metadata = result.recordsById.get(idA)!;
    assert.deepEqual(metadata.facts, {
      releaseStatus: "FINISHED",
      format: "TV",
      episodes: 12,
      episodeDurationMinutes: 24,
      totalRuntimeMinutes: null,
      releaseYear: 2024,
      audioLanguages: null,
      hasDub: null,
      contentTags: null,
      availability: null,
    });
    assert.equal(metadata.catalogueSnapshotId, "catalogue-generation-123");
    assert.equal(metadata.provenance.releaseStatus?.sourceField, "Media.status");
    assert.equal(metadata.provenance.format?.source, "anilist");
    assert.equal(metadata.provenance.format?.sourceField, "Media.format");
    assert.equal(metadata.provenance.episodes?.sourceField, "Media.episodes");
    assert.equal(metadata.provenance.episodeDurationMinutes?.sourceField, "Media.duration");
    assert.equal(metadata.provenance.releaseYear?.sourceField, "Media.seasonYear");
    assert.equal(metadata.provenance.format?.observedAt, fetchedAt);
    assert.equal(metadata.provenance.format?.retrievedAt, fetchedAt);
    assert.equal(result.diagnostics.knownReleaseStatusCount, 1);
    assert.equal(result.diagnostics.intentionallyUnknownFieldCount, 4);
  });

  it("keeps unknown release status unknown rather than assuming it has started", () => {
    const result = build([record({ status: "UNKNOWN_STATUS" })]);
    assert.equal(result.recordsById.get(idA)?.facts.releaseStatus, null);
    assert.equal(result.recordsById.get(idA)?.provenance.releaseStatus, undefined);
  });

  it("uses startDate year only when seasonYear is absent", () => {
    const result = build([record({ seasonYear: null })]);
    assert.equal(result.recordsById.get(idA)?.facts.releaseYear, 2023);
    assert.equal(result.recordsById.get(idA)?.provenance.releaseYear?.sourceField, "Media.startDate");
  });

  it("keeps unsupported language, dub, content-warning and availability facts unknown", () => {
    const result = build([record({
      genres: ["Action"], tags: [{
        id: 1, name: "Violence", category: "Theme", rank: 90,
        isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false,
      }],
    })]);
    const facts = result.recordsById.get(idA)?.facts;
    assert.equal(facts?.audioLanguages, null);
    assert.equal(facts?.hasDub, null);
    assert.equal(facts?.contentTags, null);
    assert.equal(facts?.availability, null);
    assert.equal(result.recordsById.get(idA)?.provenance.audioLanguages, undefined);
  });

  it("excludes adult and unknown-adult records and records without canonical identity", () => {
    const result = build([
      record({ id: 101, isAdult: true }),
      record({ id: 102, isAdult: null }),
      record({ id: 103, isAdult: false }),
    ], new Map([[101, idA], [102, idB]]));
    assert.equal(result.recordsById.size, 0);
    assert.equal(result.diagnostics.excludedAdultOrUnknownCount, 2);
    assert.equal(result.diagnostics.excludedUnresolvedIdentityCount, 1);
  });

  it("rejects malformed non-null provider values instead of coercing them", () => {
    assert.throws(() => build([record({ format: "UNKNOWN" })]), /Unsupported AniList anime format/);
    assert.throws(() => build([record({ episodes: 0 })]), /positive safe integer/);
    assert.throws(() => build([record({ duration: -1 })]), /positive finite number/);
    assert.throws(() => build([record({ startDate: { year: 1800, month: null, day: null }, seasonYear: null })]), /outside supported date bounds/);
    assert.throws(() => build([record({ startDate: { year: 2024, month: 13, day: null }, seasonYear: null })]), /outside supported date bounds/);
  });

  it("rejects duplicate provider IDs and canonical identity collisions", () => {
    assert.throws(() => build([record(), record()]), /Duplicate AniList record/);
    assert.throws(() => build([
      record({ id: 101 }), record({ id: 102 }),
    ], new Map([[101, idA], [102, idA]])), /Multiple AniList records resolve/);
  });

  it("rejects records retrieved after the catalogue capture", () => {
    assert.throws(() => build([record({}, "2026-12-16T11:00:00.000Z")]), /post-dates/);
  });
});
