import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProductionCatalogueSnapshot,
  createLocalAnimeIndexFromSnapshot,
  validateProductionCatalogueSnapshot,
  type ProductionCatalogueCoverage,
} from "./production-catalogue-snapshot.ts";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import { attachProductionEligibilityMetadataSnapshotId } from "./production-eligibility-metadata.ts";
import { hydrateCandidateEligibilityMetadata } from "./eligibility-metadata.ts";
import { createProductionCatalogueRuntimeContext } from "./production-catalogue-runtime.ts";

const fetchedAt = "2026-12-15T12:00:00.000Z";
function fact<T>(value: T | null) {
  return {
    value,
    provenance: { source: "anilist" as const, sourceField: "fixture", reliability: "provider-record" as const, fetchedAt },
  };
}
function record(id: number, adult: boolean | null = false): AnimeDetailRecord {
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
    synopsis: fact("A test synopsis."),
    format: fact("TV"),
    status: fact("FINISHED"),
    season: fact("SPRING"),
    seasonYear: fact(2024),
    startDate: fact("2024-04-01"),
    endDate: fact(null),
    episodes: fact(12),
    episodeDurationMinutes: fact(24),
    genres: fact(["Action"]),
    tags: fact([]),
    studios: fact([]),
    averageScore: fact(80),
    meanScore: fact(80),
    popularity: fact(1000),
    favourites: fact(10),
    adult: fact(adult),
    providerCoverAccent: fact(null),
    trailer: fact(null),
    relations: fact([]),
    recommendations: fact([]),
    sourceUrl: `https://anilist.co/anime/${id}`,
    fetchedAt,
    providerUpdatedAt: null,
  };
}
function identity(id: number) {
  return createResolvedAnimeIdentity({
    canonicalId: createCanonicalAnimeId(`production-catalogue-${String(id).padStart(4, "0")}`),
    identifiers: [createProviderIdentifier("anilist", id)],
    mappingStatus: "provider-only",
  });
}
function coverageFor(recordCount: number) {
  return {
    provider: "anilist" as const,
    scope: "bounded-discovery-cohort" as const,
    slices: [{
      sort: "POPULARITY_DESC" as const,
      pageSize: 50,
      maxPages: 100,
      pagesFetched: 1,
      recordObservations: recordCount,
      hasMoreBeyondWindow: false,
    }],
    sourceRecordCount: recordCount,
    uniqueRecordCount: recordCount,
    duplicateObservationCount: 0,
  };
}

function build(records: readonly AnimeDetailRecord[]) {
  return buildProductionCatalogueSnapshot({
    records,
    identitiesByAniListId: new Map([[1, identity(1)], [2, identity(2)], [3, identity(3)]]),
    identityRevision: 7,
    createdAt: fetchedAt,
    coverage: coverageFor(records.length),
  });
}

test("production catalogue snapshots are deterministic regardless of input order", () => {
  const left = build([record(1), record(2)]);
  const right = build([record(2), record(1)]);
  assert.equal(left.snapshot.contentSha256, right.snapshot.contentSha256);
  assert.equal(left.snapshot.generationId, right.snapshot.generationId);
  assert.deepEqual(left.snapshot.profiles.map(profile => profile.canonicalId), [
    identity(1).canonicalId,
    identity(2).canonicalId,
  ].sort());
});


test("keeps content-addressed generation IDs stable when only build time changes", () => {
  const item = record(1);
  const identities = new Map([[1, identity(1)]]);
  const first = buildProductionCatalogueSnapshot({
    records: [item],
    identitiesByAniListId: identities,
    identityRevision: 7,
    createdAt: fetchedAt,
    coverage: coverageFor(1),
  }).snapshot;
  const second = buildProductionCatalogueSnapshot({
    records: [item],
    identitiesByAniListId: identities,
    identityRevision: 7,
    createdAt: "2026-12-16T12:00:00.000Z",
    coverage: coverageFor(1),
  }).snapshot;
  assert.notEqual(first.createdAt, second.createdAt);
  assert.equal(first.contentSha256, second.contentSha256);
  assert.equal(first.generationId, second.generationId);
});

test("includes bounded discovery coverage in the content-addressed generation", () => {
  const item = record(1);
  const identities = new Map([[1, identity(1)]]);
  const base = buildProductionCatalogueSnapshot({
    records: [item],
    identitiesByAniListId: identities,
    identityRevision: 7,
    createdAt: fetchedAt,
    coverage: coverageFor(1),
  });
  const differentScope = buildProductionCatalogueSnapshot({
    records: [item],
    identitiesByAniListId: identities,
    identityRevision: 7,
    createdAt: fetchedAt,
    coverage: {
      ...coverageFor(1),
      slices: [{
        sort: "ID_DESC",
        pageSize: 50,
        maxPages: 100,
        pagesFetched: 1,
        recordObservations: 1,
        hasMoreBeyondWindow: false,
      }],
    },
  });
  assert.notEqual(base.snapshot.generationId, differentScope.snapshot.generationId);
  assert.equal(base.snapshot.schemaVersion, 3);
  assert.equal(base.snapshot.coverage.uniqueRecordCount, 1);
});

test("accepts an explicitly bounded 5,000-record slice without claiming exhaustive coverage", () => {
  const result = buildProductionCatalogueSnapshot({
    records: [record(1)],
    identitiesByAniListId: new Map([[1, identity(1)]]),
    identityRevision: 7,
    createdAt: fetchedAt,
    coverage: {
      provider: "anilist",
      scope: "bounded-discovery-cohort",
      slices: [{
        sort: "ID_DESC",
        pageSize: 50,
        maxPages: 100,
        pagesFetched: 100,
        recordObservations: 5_000,
        hasMoreBeyondWindow: true,
      }],
      sourceRecordCount: 5_000,
      uniqueRecordCount: 1,
      duplicateObservationCount: 4_999,
    },
  });
  assert.equal(result.snapshot.coverage.slices[0].hasMoreBeyondWindow, true);
  assert.equal(result.snapshot.coverage.scope, "bounded-discovery-cohort");
});

test("rejects incomplete, duplicated or inconsistent coverage manifests", () => {
  const item = record(1);
  const identities = new Map([[1, identity(1)]]);
  const base = coverageFor(1);
  const buildWithCoverage = (coverage: ProductionCatalogueCoverage) => buildProductionCatalogueSnapshot({
    records: [item],
    identitiesByAniListId: identities,
    identityRevision: 7,
    createdAt: fetchedAt,
    coverage,
  });

  assert.throws(() => buildWithCoverage({
    ...base,
    uniqueRecordCount: 2,
  }), /record counts do not reconcile/);
  assert.throws(() => buildWithCoverage({
    ...base,
    slices: [{ ...base.slices[0], hasMoreBeyondWindow: true }],
  }), /window limit/);
  assert.throws(() => buildWithCoverage({
    ...base,
    slices: [base.slices[0], base.slices[0]],
    sourceRecordCount: 2,
    duplicateObservationCount: 1,
  }), /unique, sorted/);
});

test("excludes adult or unknown records and records without a resolved Nexus identity", () => {
  const result = build([record(1, false), record(2, null), record(99, false)]);
  assert.deepEqual(result.diagnostics, {
    inputRecordCount: 3,
    indexedProfileCount: 1,
    excludedAdultOrUnknownCount: 1,
    excludedUnresolvedIdentityCount: 1,
  });
  assert.equal(result.snapshot.profileCount, 1);
});

test("rejects duplicate provider records and duplicate canonical assignments", () => {
  assert.throws(() => build([record(1), record(1)]), /Duplicate AniList record/);
  assert.throws(() => buildProductionCatalogueSnapshot({
    records: [record(1), record(2)],
    identitiesByAniListId: new Map([
      [1, identity(1)],
      [2, createResolvedAnimeIdentity({
        canonicalId: identity(1).canonicalId,
        identifiers: [createProviderIdentifier("anilist", 2)],
        mappingStatus: "provider-only",
      })],
    ]),
    identityRevision: 7,
    createdAt: fetchedAt,
    coverage: coverageFor(2),
  }), /same canonical ID/);
});

test("validates the immutable generation hash, ordering and payload", () => {
  const snapshot = build([record(1), record(2)]).snapshot;
  assert.equal(validateProductionCatalogueSnapshot(snapshot), snapshot);
  const tampered = {
    ...snapshot,
    profiles: [snapshot.profiles[0], {
      ...snapshot.profiles[1],
      facts: [],
    }],
  };
  assert.throws(() => validateProductionCatalogueSnapshot(tampered), /content hash/);
  assert.ok(Object.isFrozen(snapshot));
  assert.ok(Object.isFrozen(snapshot.profiles));
  assert.ok(Object.isFrozen(snapshot.profiles[0].facts));
});


test("commits eligibility provenance into the generation hash independently of ItemProfile content", () => {
  const original = record(1);
  const changedEligibilityObservation: AnimeDetailRecord = {
    ...original,
    format: {
      ...original.format,
      provenance: {
        ...original.format.provenance,
        fetchedAt: "2026-12-15T11:00:00.000Z",
      },
    },
  };
  const base = build([original]).snapshot;
  const changed = build([changedEligibilityObservation]).snapshot;
  assert.deepEqual(base.profiles, changed.profiles);
  assert.notDeepEqual(base.eligibilityMetadata, changed.eligibilityMetadata);
  assert.notEqual(base.contentSha256, changed.contentSha256);
  assert.notEqual(base.generationId, changed.generationId);
});

test("requires one sorted eligibility record for each exact profile identity", () => {
  const snapshot = build([record(1), record(2)]).snapshot;
  assert.equal(snapshot.eligibilityMetadata.length, 2);
  assert.equal("catalogueSnapshotId" in snapshot.eligibilityMetadata[0]!, false);
  assert.deepEqual(
    snapshot.eligibilityMetadata.map(item => item.canonicalId),
    snapshot.profiles.map(item => item.canonicalId),
  );
  assert.throws(() => validateProductionCatalogueSnapshot({
    ...snapshot,
    eligibilityMetadata: [snapshot.eligibilityMetadata[0]],
  }), /metadata count/);
  assert.throws(() => validateProductionCatalogueSnapshot({
    ...snapshot,
    eligibilityMetadata: [
      snapshot.eligibilityMetadata[0],
      snapshot.eligibilityMetadata[0],
    ],
  }), /align with profile identities/);
});

test("rejects known eligibility facts without provenance before accepting a snapshot", () => {
  const snapshot = build([record(1)]).snapshot;
  const metadata = snapshot.eligibilityMetadata[0];
  assert.ok(metadata);
  const tampered = {
    ...snapshot,
    eligibilityMetadata: [{
      ...metadata,
      provenance: {},
    }],
  };
  assert.throws(() => validateProductionCatalogueSnapshot(tampered), /missing source provenance/);
});

test("attaches the generation ID after hashing and downgrades persisted stale facts at request time", () => {
  const snapshot = build([record(1)]).snapshot;
  const recordsById = attachProductionEligibilityMetadataSnapshotId(
    new Map(snapshot.eligibilityMetadata.map(item => [item.canonicalId, item] as const)),
    snapshot.generationId,
  );
  const hydrated = hydrateCandidateEligibilityMetadata({
    candidateIds: snapshot.profiles.map(profile => profile.canonicalId),
    recordsById,
    catalogueSnapshotId: snapshot.generationId,
    freshnessPolicy: {
      policyVersion: "snapshot-request-test-v1",
      maxAgeMsByField: {
        format: 86_400_000,
        episodes: 30 * 86_400_000,
        episodeDurationMinutes: 30 * 86_400_000,
        totalRuntimeMinutes: 30 * 86_400_000,
        releaseYear: 365 * 86_400_000,
        releaseStatus: 30 * 86_400_000,
        audioLanguages: 7 * 86_400_000,
        hasDub: 7 * 86_400_000,
        contentTags: 30 * 86_400_000,
        availability: 86_400_000,
      },
    },
    now: "2026-12-17T12:00:00.000Z",
  });
  const canonicalId = snapshot.profiles[0].canonicalId;
  assert.equal(hydrated.factsById.get(canonicalId)?.format, null);
  assert.equal(hydrated.factsById.get(canonicalId)?.episodes, 12);
  assert.equal(hydrated.diagnostics.staleFieldCount, 1);
});

test("builds the existing local query index only from a validated production generation", () => {
  const snapshot = build([record(1), record(2)]).snapshot;
  const index = createLocalAnimeIndexFromSnapshot(snapshot);
  assert.equal(index.size, 2);
  assert.equal(index.diagnostics.profileCount, 2);
  assert.ok(index.searchByFeatureTargets([
    { feature: "action-intensity", direction: "prefer", importance: "strong" },
  ], 10).length > 0);
  const tampered = { ...snapshot, identityRevision: 8 };
  assert.throws(() => createLocalAnimeIndexFromSnapshot(tampered), /content hash/);
});

test("builds all recommendation runtime maps from the same validated generation", () => {
  const snapshot = build([record(1), record(2)]).snapshot;
  const runtime = createProductionCatalogueRuntimeContext(snapshot);

  assert.equal(runtime.generationId, snapshot.generationId);
  assert.equal(runtime.identityRevision, snapshot.identityRevision);
  assert.equal(runtime.profileCount, 2);
  assert.equal(runtime.index.size, 2);
  assert.equal(runtime.itemProfilesById.size, 2);
  assert.equal(runtime.eligibilityMetadataById.size, 2);

  for (const profile of snapshot.profiles) {
    const metadata = runtime.eligibilityMetadataById.get(profile.canonicalId);
    assert.ok(metadata);
    assert.equal(metadata.canonicalId, profile.canonicalId);
    assert.equal(metadata.catalogueSnapshotId, snapshot.generationId);
    assert.equal(runtime.itemProfilesById.get(profile.canonicalId), profile);
  }
});

test("rejects a tampered snapshot before exposing runtime recommendation maps", () => {
  const snapshot = build([record(1)]).snapshot;
  const tampered = {
    ...snapshot,
    eligibilityMetadata: [{
      ...snapshot.eligibilityMetadata[0],
      facts: {
        ...snapshot.eligibilityMetadata[0].facts,
        episodes: 999,
      },
    }],
  };
  assert.throws(() => createProductionCatalogueRuntimeContext(tampered), /content hash/);
});
