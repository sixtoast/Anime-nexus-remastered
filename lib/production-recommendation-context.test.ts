import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildProductionCatalogueSnapshot,
  type ProductionCatalogueCoverage,
} from "./production-catalogue-snapshot.ts";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import { createProductionRecommendationCatalogueContext } from "./production-recommendation-context.ts";
import { hydrateCandidateEligibilityMetadata } from "./eligibility-metadata.ts";

const capturedAt = "2026-12-15T12:00:00.000Z";
const safeTag = {
  id: 101, name: "Friends to Lovers", category: "Theme", rank: 85,
  isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false,
};
const unsafeTags = [
  safeTag,
  { id: 102, name: "Adult Content", category: "Theme", rank: 90,
    isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: true },
  { id: 103, name: "Major Spoiler", category: "Theme", rank: 95,
    isGeneralSpoiler: true, isMediaSpoiler: false, isAdult: false },
  { id: 104, name: "Unknown Safety", category: "Theme", rank: 90,
    isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: null },
  { id: 105, name: "Found Family", category: "Theme", rank: 10,
    isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false },
];

function fact<T>(value: T | null) {
  return {
    value,
    provenance: {
      source: "anilist" as const,
      sourceField: "fixture",
      reliability: "provider-record" as const,
      fetchedAt: capturedAt,
    },
  };
}
function record(id: number, format: "TV" | "MOVIE" = "TV"): AnimeDetailRecord {
  return {
    identity: {
      canonicalId: null,
      anilistId: id,
      malId: null,
      providerIdentifiers: [createProviderIdentifier("anilist", id)],
      mappingEvidence: [],
      mappingStatus: "provider-only",
    },
    titles: { preferred: fact(`Anime ${id}`), english: fact(`Anime ${id}`), romaji: fact(null), native: fact(null) },
    synopsis: fact("A source synopsis."),
    format: fact(format),
    status: fact("FINISHED"),
    season: fact("SPRING"),
    seasonYear: fact(2024),
    startDate: fact("2024-04-01"),
    endDate: fact(null),
    episodes: fact(format === "MOVIE" ? 1 : 12),
    episodeDurationMinutes: fact(format === "MOVIE" ? 110 : 24),
    genres: fact(["Action"]),
    tags: fact(id === 1 ? unsafeTags : [safeTag]),
    studios: fact(["Studio"]),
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
    fetchedAt: capturedAt,
    providerUpdatedAt: null,
  };
}
function identity(id: number) {
  return createResolvedAnimeIdentity({
    canonicalId: createCanonicalAnimeId(`production-context-${String(id).padStart(4, "0")}`),
    identifiers: [createProviderIdentifier("anilist", id)],
    mappingStatus: "provider-only",
  });
}
function coverage(count: number): ProductionCatalogueCoverage {
  return {
    provider: "anilist",
    scope: "bounded-discovery-cohort",
    slices: [{
      sort: "POPULARITY_DESC",
      pageSize: 50,
      maxPages: 100,
      pagesFetched: 1,
      recordObservations: count,
      hasMoreBeyondWindow: false,
    }],
    sourceRecordCount: count,
    uniqueRecordCount: count,
    duplicateObservationCount: 0,
  };
}
function snapshot() {
  const records = [record(1), record(2, "MOVIE")];
  return buildProductionCatalogueSnapshot({
    records,
    identitiesByAniListId: new Map([[1, identity(1)], [2, identity(2)]]),
    identityRevision: 9,
    createdAt: capturedAt,
    coverage: coverage(records.length),
  }).snapshot;
}

describe("production recommendation catalogue context", () => {
  it("builds index, profile map and eligibility map from one validated generation", () => {
    const productionSnapshot = snapshot();
    const context = createProductionRecommendationCatalogueContext(productionSnapshot);
    assert.equal(context.catalogueSnapshotId, productionSnapshot.generationId);
    assert.equal(context.snapshotCreatedAt, capturedAt);
    assert.equal(context.identityRevision, 9);
    assert.equal(context.index.size, 2);
    assert.equal(context.itemProfilesById.size, 2);
    assert.equal(context.eligibilityMetadataById.size, 2);
    assert.deepEqual([...context.itemProfilesById.keys()], productionSnapshot.profiles.map(item => item.canonicalId));
    assert.ok(context.itemProfilesById.has(identity(1).canonicalId));
    assert.ok(![...context.eligibilityMetadataById.keys()].some(id => String(id).includes("benchmark")));
  });

  it("maps source-attributed production facts and leaves unsupported fields unknown", () => {
    const productionSnapshot = snapshot();
    const context = createProductionRecommendationCatalogueContext(productionSnapshot);
    const hydrated = hydrateCandidateEligibilityMetadata({
      candidateIds: [identity(1).canonicalId, identity(2).canonicalId],
      recordsById: context.eligibilityMetadataById,
      catalogueSnapshotId: context.catalogueSnapshotId,
      now: capturedAt,
    });
    const tv = hydrated.factsById.get(identity(1).canonicalId)!;
    assert.equal(tv.format, "TV");
    assert.equal(tv.episodes, 12);
    assert.equal(tv.episodeDurationMinutes, 24);
    assert.equal(tv.releaseYear, 2024);
    assert.deepEqual(tv.contentTags, ["Found Family", "Friends to Lovers"]);
    const tvMetadata = context.eligibilityMetadataById.get(identity(1).canonicalId)!;
    assert.equal(tvMetadata.provenance.format?.sourceField, "Media.format");
    assert.equal(tvMetadata.provenance.episodes?.sourceField, "Media.episodes");
    assert.equal(tvMetadata.provenance.episodeDurationMinutes?.sourceField, "Media.duration");
    assert.equal(tvMetadata.provenance.releaseYear?.sourceField, "Media.seasonYear");
    assert.equal(tv.audioLanguages, null);
    assert.equal(tv.hasDub, null);
    assert.equal(tv.availability, null);

    const movie = hydrated.factsById.get(identity(2).canonicalId)!;
    assert.equal(movie.format, "MOVIE");
    assert.equal(movie.episodes, 1);
    assert.equal(movie.episodeDurationMinutes, 110);
    assert.equal(movie.totalRuntimeMinutes, null);
    assert.equal(hydrated.diagnostics.currentFieldCount, 10);
    assert.equal(context.diagnostics.eligibilityMetadata.contentTagCount, 3);
    assert.equal(context.diagnostics.eligibilityHydration.currentFieldCount, 10);
    assert.equal(context.diagnostics.eligibilityHydration.unknownFieldCount, 8);
  });

  it("never maps adult, spoiler or unknown-safety AniList tags into content exclusions", () => {
    const context = createProductionRecommendationCatalogueContext(snapshot());
    const profile = context.itemProfilesById.get(identity(1).canonicalId)!;
    const tagFacts = profile.facts.filter(item => item.field === "contentTag");
    assert.deepEqual(tagFacts.map(item => item.value).sort(), ["Found Family", "Friends to Lovers"]);
    const metadata = context.eligibilityMetadataById.get(identity(1).canonicalId)!;
    assert.deepEqual(metadata.facts.contentTags, ["Found Family", "Friends to Lovers"]);
    assert.equal(metadata.provenance.contentTags?.sourceField, "Media.tags[].name");
  });

  it("rejects a modified production snapshot before building recommendation inputs", () => {
    const original = snapshot();
    const tampered = { ...original, identityRevision: original.identityRevision + 1 };
    assert.throws(() => createProductionRecommendationCatalogueContext(tampered), /content hash/);
  });
});
