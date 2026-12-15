import test from "node:test";
import assert from "node:assert/strict";
import { buildProductionItemProfile } from "./production-item-profile.ts";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";

function record(overrides: Partial<AnimeDetailRecord> = {}): AnimeDetailRecord {
  const fetchedAt = "2026-12-15T12:00:00.000Z";
  const fact = <T,>(value: T | null) => ({
    value,
    provenance: { source: "anilist" as const, sourceField: "test", reliability: "provider-record" as const, fetchedAt },
  });
  return {
    identity: {
      canonicalId: null,
      anilistId: 100,
      malId: 200,
      providerIdentifiers: [createProviderIdentifier("anilist", 100), createProviderIdentifier("mal", 200)],
      mappingEvidence: [],
      mappingStatus: "cross-provider-verified",
    },
    titles: { preferred: fact("Test Anime"), english: fact("Test Anime"), romaji: fact("Test Anime"), native: fact(null) },
    synopsis: fact("A synopsis."),
    format: fact("TV"),
    status: fact("FINISHED"),
    season: fact("SPRING"),
    seasonYear: fact(2024),
    startDate: fact("2024-04-01"),
    endDate: fact(null),
    episodes: fact(12),
    episodeDurationMinutes: fact(24),
    genres: fact(["Action", "Romance"]),
    tags: fact([{
      id: 1, name: "Friends to Lovers", category: "Theme", rank: 85,
      isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false,
    }]),
    studios: fact(["Studio"]),
    averageScore: fact(80),
    meanScore: fact(80),
    popularity: fact(1000),
    favourites: fact(100),
    adult: fact(false),
    providerCoverAccent: fact(null),
    trailer: fact(null),
    relations: fact([{ id: 101, relationType: "SEQUEL", title: "Next", format: "TV" }]),
    recommendations: fact([]),
    sourceUrl: "https://anilist.co/anime/100",
    fetchedAt,
    providerUpdatedAt: null,
    ...overrides,
  };
}

function identity() {
  return createResolvedAnimeIdentity({
    canonicalId: createCanonicalAnimeId("production-test-100"),
    identifiers: [createProviderIdentifier("anilist", 100), createProviderIdentifier("mal", 200)],
    mappingStatus: "cross-provider-verified",
    evidence: [{
      source: createProviderIdentifier("anilist", 100),
      target: createProviderIdentifier("mal", 200),
      method: "provider-cross-reference",
      confidence: 0.95,
      observedAt: "2026-12-15T12:00:00.000Z",
    }],
  });
}

test("production profile uses the verified Nexus canonical ID, never provider or benchmark IDs", () => {
  const profile = buildProductionItemProfile({ record: record(), identity: identity() });
  assert.equal(profile.canonicalId, identity().canonicalId);
  assert.match(profile.canonicalId, /^anime:production-test-100$/);
  assert.ok(profile.facts.some(fact => fact.field === "title" && fact.value === "Test Anime"));
});

test("production profile maps controlled genre and tag evidence with provenance", () => {
  const base = record();
  const lowRankSafeTag = {
    id: 2, name: "Found Family", category: "Theme", rank: 10,
    isGeneralSpoiler: false, isMediaSpoiler: false, isAdult: false,
  };
  const profile = buildProductionItemProfile({
    record: {
      ...base,
      tags: { ...base.tags, value: [...(base.tags.value ?? []), lowRankSafeTag] },
    },
    identity: identity(),
  });
  assert.ok(profile.features.some(feature => feature.feature === "action-intensity" && feature.source === "structured-metadata"));
  assert.ok(profile.features.some(feature => feature.feature === "relationship-progression" && feature.source === "provider-tag"));
  assert.ok(profile.features.every(feature => feature.sourceRef.startsWith("anilist:100:")));
  assert.ok(profile.facts.some(fact => fact.field === "contentTag" &&
    fact.value === "Friends to Lovers" && fact.sourceRef === "anilist:100:tag:1"));
  assert.ok(profile.facts.some(fact => fact.field === "contentTag" && fact.value === "Found Family"));
  assert.equal(profile.features.some(feature => feature.feature === "found-family"), false);
});

test("relationships are linked only through already-resolved canonical identities", () => {
  const target = createCanonicalAnimeId("production-test-101");
  const profile = buildProductionItemProfile({
    record: record(),
    identity: identity(),
    canonicalIdByAniListId: new Map([[101, target]]),
  });
  assert.equal(profile.relationships.length, 1);
  assert.equal(profile.relationships[0].target, target);
  assert.equal(profile.relationships[0].relation, "sequel");
  const unresolved = buildProductionItemProfile({ record: record(), identity: identity() });
  assert.equal(unresolved.relationships.length, 0);
});

test("rejects an identity that does not own the record's AniList identifier", () => {
  const wrong = createResolvedAnimeIdentity({
    canonicalId: createCanonicalAnimeId("production-test-999"),
    identifiers: [createProviderIdentifier("anilist", 999)],
    mappingStatus: "provider-only",
  });
  assert.throws(() => buildProductionItemProfile({ record: record(), identity: wrong }), /does not contain/);
});

test("rejects adult or unknown adult-status records instead of silently indexing them", () => {
  assert.throws(() => buildProductionItemProfile({
    record: record({ adult: { value: null, provenance: { source: "anilist", sourceField: "Media.isAdult", reliability: "provider-record", fetchedAt: "2026-12-15T12:00:00.000Z" } } }),
    identity: identity(),
  }), /explicitly non-adult/);
});


test("unknown tag rank or safety flags never become production preference evidence", () => {
  const unknownRank = record();
  if (!unknownRank.tags.value) throw new Error("Expected fixture tag");
  unknownRank.tags.value[0].rank = null;
  const rankProfile = buildProductionItemProfile({ record: unknownRank, identity: identity() });
  assert.equal(rankProfile.features.some(feature => feature.feature === "relationship-progression"), false);
  assert.equal(rankProfile.facts.some(fact => fact.field === "tags"), false);
  assert.equal(rankProfile.facts.some(fact => fact.field === "contentTag"), false);

  const unknownSafety = record();
  if (!unknownSafety.tags.value) throw new Error("Expected fixture tag");
  unknownSafety.tags.value[0].isAdult = null;
  const safetyProfile = buildProductionItemProfile({ record: unknownSafety, identity: identity() });
  assert.equal(safetyProfile.features.some(feature => feature.feature === "relationship-progression"), false);
  assert.equal(safetyProfile.facts.some(fact => fact.field === "tags"), false);
  assert.equal(safetyProfile.facts.some(fact => fact.field === "contentTag"), false);
});
