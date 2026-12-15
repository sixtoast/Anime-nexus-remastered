import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import { mapAniListMediaRecord, type AniListMedia } from "./anime-catalogue.ts";
import {
  buildProductionCatalogueSnapshot,
  type ProductionCatalogueCoverage,
} from "./production-catalogue-snapshot.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import { createProductionRecommendationCatalogueContext } from "./production-recommendation-context.ts";

const capturedAt = "2026-12-16T10:00:00.000Z";
const fetchedAt = "2026-12-16T09:00:00.000Z";
const idA = createCanonicalAnimeId("01JCONTEXT0001");
const idB = createCanonicalAnimeId("01JCONTEXT0002");
const idAdult = createCanonicalAnimeId("01JCONTEXT0003");
const idUnknownAdult = createCanonicalAnimeId("01JCONTEXT0004");

const freshnessPolicy: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "production-eligibility-test-v1",
  maxAgeMsByField: {
    format: 30 * 86_400_000,
    episodes: 7 * 86_400_000,
    episodeDurationMinutes: 7 * 86_400_000,
    totalRuntimeMinutes: 7 * 86_400_000,
    releaseYear: 365 * 86_400_000,
    audioLanguages: 7 * 86_400_000,
    hasDub: 7 * 86_400_000,
    contentTags: 7 * 86_400_000,
    availability: 86_400_000,
  },
};

function record(id: number, overrides: Partial<AniListMedia> = {}, at = fetchedAt) {
  const media: AniListMedia = {
    id, idMal: null, format: "TV", episodes: 12, duration: 24,
    seasonYear: 2024, startDate: { year: 2023, month: 4, day: 2 },
    isAdult: false, tags: [{
      id: 1, name: "Violence", category: "Theme", rank: 90,
      isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false,
    }],
    ...overrides,
  };
  return mapAniListMediaRecord(media, at);
}

function resolvedIdentity(id: number, canonicalId: typeof idA) {
  return createResolvedAnimeIdentity({
    canonicalId,
    identifiers: [createProviderIdentifier("anilist", id)],
    mappingStatus: "provider-only",
  });
}

function makeSnapshot(records: ReturnType<typeof record>[]) {
  const identities = new Map([
    [101, resolvedIdentity(101, idA)],
    [102, resolvedIdentity(102, idB)],
    [103, resolvedIdentity(103, idAdult)],
    [104, resolvedIdentity(104, idUnknownAdult)],
  ]);
  const coverage: ProductionCatalogueCoverage = {
    provider: "anilist",
    scope: "bounded-discovery-cohort",
    slices: [{
      sort: "POPULARITY_DESC",
      pageSize: 50,
      maxPages: 100,
      pagesFetched: 1,
      recordObservations: records.length,
      hasMoreBeyondWindow: false,
    }],
    sourceRecordCount: records.length,
    uniqueRecordCount: records.length,
    duplicateObservationCount: 0,
  };
  const snapshot = buildProductionCatalogueSnapshot({
    records,
    identitiesByAniListId: identities,
    identityRevision: 12,
    createdAt: capturedAt,
    coverage,
  }).snapshot;
  return { snapshot, identities };
}

describe("production recommendation catalogue context", () => {
  it("assembles index, profiles and production eligibility from one generation", () => {
    const records = [
      record(101),
      record(102, { format: "MOVIE", episodes: 1, duration: 110 }),
      record(103, { isAdult: true }),
      record(104, { isAdult: null }),
      record(105),
    ];
    const { snapshot, identities } = makeSnapshot(records);
    const context = createProductionRecommendationCatalogueContext({
      snapshot, records, identitiesByAniListId: identities,
      eligibilityFreshnessPolicy: freshnessPolicy,
    });
    assert.equal(context.catalogueSnapshotId, snapshot.generationId);
    assert.equal(context.snapshotCreatedAt, capturedAt);
    assert.equal(context.identityRevision, 12);
    assert.equal(context.index.size, 2);
    assert.equal(context.itemProfilesById.size, 2);
    assert.equal(context.eligibilityMetadataById.size, 2);
    assert.ok(context.itemProfilesById.has(idA));
    assert.ok(context.itemProfilesById.has(idB));
    assert.deepEqual([...context.itemProfilesById.keys()], [...context.eligibilityMetadataById.keys()]);
    assert.equal(context.eligibilityFreshnessPolicy.policyVersion, freshnessPolicy.policyVersion);
    assert.equal(context.diagnostics.eligibilityMetadata.excludedAdultOrUnknownCount, 2);
    assert.equal(context.diagnostics.eligibilityMetadata.excludedUnresolvedIdentityCount, 1);
    assert.equal(context.diagnostics.eligibilityHydration.currentFieldCount, 8);
    assert.equal(context.diagnostics.eligibilityHydration.unknownFieldCount, 10);
  });

  it("preserves explicit AniList provenance and leaves unsupported fields unknown", () => {
    const records = [
      record(101),
      record(102, { format: "MOVIE", episodes: 1, duration: 110 }),
    ];
    const { snapshot, identities } = makeSnapshot(records);
    const context = createProductionRecommendationCatalogueContext({
      snapshot, records, identitiesByAniListId: identities,
      eligibilityFreshnessPolicy: freshnessPolicy,
    });
    const tv = context.eligibilityMetadataById.get(idA)!;
    assert.deepEqual(tv.facts, {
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
    assert.equal(tv.provenance.format?.sourceField, "Media.format");
    assert.equal(tv.provenance.episodes?.sourceField, "Media.episodes");
    assert.equal(tv.provenance.episodeDurationMinutes?.sourceField, "Media.duration");
    assert.equal(tv.provenance.releaseYear?.sourceField, "Media.seasonYear");
    assert.equal(tv.facts.contentTags, null);

    const movie = context.eligibilityMetadataById.get(idB)!;
    assert.equal(movie.facts.format, "MOVIE");
    assert.equal(movie.facts.episodes, 1);
    assert.equal(movie.facts.episodeDurationMinutes, 110);
    assert.equal(movie.facts.totalRuntimeMinutes, null);
  });

  it("applies the field-specific freshness policy during context validation", () => {
    const oldFetchedAt = "2026-11-01T09:00:00.000Z";
    const records = [record(101, {}, oldFetchedAt)];
    const { snapshot, identities } = makeSnapshot(records);
    const context = createProductionRecommendationCatalogueContext({
      snapshot, records, identitiesByAniListId: identities,
      eligibilityFreshnessPolicy: freshnessPolicy,
    });
    assert.equal(context.diagnostics.eligibilityHydration.staleFieldCount, 3);
    assert.equal(context.diagnostics.eligibilityHydration.currentFieldCount, 1);
  });

  it("rejects provider identity-map keys that do not match the resolved AniList identifier", () => {
    const records = [record(101)];
    const { snapshot } = makeSnapshot(records);
    const mismatchedIdentities = new Map([[101, resolvedIdentity(102, idA)]]);
    assert.throws(() => createProductionRecommendationCatalogueContext({
      snapshot, records, identitiesByAniListId: mismatchedIdentities,
      eligibilityFreshnessPolicy: freshnessPolicy,
    }), /mismatched AniList identifier/);
  });

  it("rejects raw records that do not match the immutable snapshot facts", () => {
    const snapshotRecords = [record(101)];
    const { snapshot, identities } = makeSnapshot(snapshotRecords);
    const changedRecords = [record(101, { episodes: 10 })];
    assert.throws(() => createProductionRecommendationCatalogueContext({
      snapshot, records: changedRecords, identitiesByAniListId: identities,
      eligibilityFreshnessPolicy: freshnessPolicy,
    }), /does not match its ItemProfile fact/);
  });

  it("rejects invalid freshness policies before exposing a context", () => {
    const records = [record(101)];
    const { snapshot, identities } = makeSnapshot(records);
    const invalidPolicy = {
      ...freshnessPolicy,
      maxAgeMsByField: { ...freshnessPolicy.maxAgeMsByField, availability: 0 },
    };
    assert.throws(() => createProductionRecommendationCatalogueContext({
      snapshot, records, identitiesByAniListId: identities,
      eligibilityFreshnessPolicy: invalidPolicy,
    }), /positive finite number/);
  });
});
