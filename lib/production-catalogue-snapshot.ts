import { createHash } from "node:crypto";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import {
  attachProductionEligibilityMetadataSnapshotId,
  buildProductionEligibilityMetadataContent,
  type ProductionEligibilityMetadataContentRecord,
} from "./production-eligibility-metadata.ts";
import {
  hydrateCandidateEligibilityMetadata,
  type EligibilityFactField,
} from "./eligibility-metadata.ts";
import { buildProductionItemProfile } from "./production-item-profile.ts";
import type { ResolvedAnimeIdentity } from "./domain/anime-identity.ts";
import { validateItemProfile, type ItemProfile } from "./domain/recommendation.ts";
import {
  LocalAnimeIndex,
  type LocalAnimeIndexPolicy,
} from "./local-anime-index.ts";

export type ProductionCatalogueSort = "POPULARITY_DESC" | "SCORE_DESC" | "ID_DESC";

export interface ProductionCatalogueCoverageSlice {
  readonly sort: ProductionCatalogueSort;
  readonly pageSize: number;
  readonly maxPages: number;
  readonly pagesFetched: number;
  readonly recordObservations: number;
  /** True when the configured 5,000-record window ended while more provider pages remained. */
  readonly hasMoreBeyondWindow: boolean;
}

export interface ProductionCatalogueCoverage {
  readonly provider: "anilist";
  /** This is an intentionally bounded discovery cohort, not the entire AniList catalogue. */
  readonly scope: "bounded-discovery-cohort";
  readonly slices: readonly ProductionCatalogueCoverageSlice[];
  readonly sourceRecordCount: number;
  readonly uniqueRecordCount: number;
  readonly duplicateObservationCount: number;
}

export interface ProductionCatalogueSnapshot {
  readonly schemaVersion: 3;
  readonly generationId: string;
  readonly createdAt: string;
  readonly identityRevision: number;
  readonly source: {
    readonly provider: "anilist";
    readonly kind: "live-provider-records";
    readonly profileSchemaVersion: 1;
  };
  readonly profileCount: number;
  readonly coverage: ProductionCatalogueCoverage;
  readonly profiles: readonly ItemProfile[];
  /** Source-attributed hard-eligibility facts, committed by the generation hash. */
  readonly eligibilityMetadata: readonly ProductionEligibilityMetadataContentRecord[];
  readonly contentSha256: string;
}

export interface ProductionCatalogueBuildDiagnostics {
  readonly inputRecordCount: number;
  readonly indexedProfileCount: number;
  readonly excludedAdultOrUnknownCount: number;
  readonly excludedUnresolvedIdentityCount: number;
}

export interface ProductionCatalogueBuildResult {
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly diagnostics: ProductionCatalogueBuildDiagnostics;
}

function assertTimestamp(value: string, label: string): void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError(`${label} must be a canonical ISO timestamp`);
  }
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    const serialised = JSON.stringify(value);
    if (serialised === undefined) throw new TypeError("Snapshot payload contains a non-serialisable value");
    return serialised;
  }
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map(key =>
    `${JSON.stringify(key)}:${stableJson(record[key])}`,
  ).join(",")}}`;
}

function compareStableText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function canonicaliseProfile(profile: ItemProfile): ItemProfile {
  return {
    ...profile,
    facts: [...profile.facts].sort((a, b) =>
      compareStableText(a.field, b.field) || compareStableText(a.sourceRef, b.sourceRef),
    ),
    features: [...profile.features].sort((a, b) =>
      compareStableText(a.feature, b.feature) ||
      compareStableText(a.source, b.source) ||
      compareStableText(a.sourceRef, b.sourceRef) ||
      compareStableText(a.observedAt, b.observedAt),
    ),
    relationships: [...profile.relationships].sort((a, b) =>
      compareStableText(a.target, b.target) ||
      compareStableText(a.relation, b.relation) ||
      compareStableText(a.sourceRef, b.sourceRef),
    ),
  };
}

function contentHash(input: {
  readonly schemaVersion: 3;
  readonly identityRevision: number;
  readonly profileCount: number;
  readonly coverage: ProductionCatalogueCoverage;
  readonly profiles: readonly ItemProfile[];
  readonly eligibilityMetadata: readonly ProductionEligibilityMetadataContentRecord[];
}): string {
  return createHash("sha256").update(stableJson(input)).digest("hex");
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function validateProductionCatalogueCoverage(
  coverage: ProductionCatalogueCoverage,
  inputRecordCount: number,
): ProductionCatalogueCoverage {
  if (!coverage || typeof coverage !== "object" ||
      coverage.provider !== "anilist" || coverage.scope !== "bounded-discovery-cohort") {
    throw new TypeError("Production catalogue coverage scope is invalid");
  }
  if (!Array.isArray(coverage.slices) || coverage.slices.length === 0) {
    throw new TypeError("Production catalogue coverage must contain at least one completed slice");
  }

  const allowedSorts = new Set<ProductionCatalogueSort>([
    "POPULARITY_DESC", "SCORE_DESC", "ID_DESC",
  ]);
  let previousSort = "";
  let observedRecords = 0;
  const seenSorts = new Set<string>();
  for (const slice of coverage.slices) {
    if (!slice || typeof slice !== "object" ||
        !allowedSorts.has(slice.sort) || seenSorts.has(slice.sort) ||
        slice.sort <= previousSort) {
      throw new TypeError("Production catalogue coverage slices must use unique, sorted AniList sort modes");
    }
    previousSort = slice.sort;
    seenSorts.add(slice.sort);
    if (!Number.isSafeInteger(slice.pageSize) || slice.pageSize < 1 || slice.pageSize > 50 ||
        !Number.isSafeInteger(slice.maxPages) || slice.maxPages < 1 || slice.maxPages > 100 ||
        slice.pageSize * slice.maxPages > 5_000 ||
        !Number.isSafeInteger(slice.pagesFetched) || slice.pagesFetched < 1 ||
        slice.pagesFetched > slice.maxPages ||
        !Number.isSafeInteger(slice.recordObservations) || slice.recordObservations < 0 ||
        slice.recordObservations > slice.pageSize * slice.pagesFetched ||
        typeof slice.hasMoreBeyondWindow !== "boolean") {
      throw new TypeError("Production catalogue coverage slice metadata is invalid");
    }
    if (slice.hasMoreBeyondWindow &&
        (slice.pagesFetched !== slice.maxPages ||
         slice.recordObservations !== slice.pageSize * slice.maxPages)) {
      throw new TypeError("A bounded slice can report remaining provider pages only at its configured window limit");
    }
    observedRecords += slice.recordObservations;
  }

  if (!Number.isSafeInteger(coverage.sourceRecordCount) ||
      coverage.sourceRecordCount < 1 ||
      coverage.sourceRecordCount !== observedRecords ||
      !Number.isSafeInteger(coverage.uniqueRecordCount) ||
      coverage.uniqueRecordCount < 1 ||
      coverage.uniqueRecordCount !== inputRecordCount ||
      !Number.isSafeInteger(coverage.duplicateObservationCount) ||
      coverage.duplicateObservationCount !== coverage.sourceRecordCount - coverage.uniqueRecordCount ||
      coverage.duplicateObservationCount < 0) {
    throw new TypeError("Production catalogue coverage record counts do not reconcile");
  }
  return coverage;
}

/**
 * Builds a deterministic, immutable production catalogue generation.
 *
 * This path accepts only live AnimeDetailRecord inputs and resolved Nexus
 * identities. Benchmark snapshots and benchmarkEntityId values are not
 * dependencies of this module. Records without a resolved identity, or without
 * an explicit non-adult status, are excluded and counted in diagnostics.
 */
export function buildProductionCatalogueSnapshot(input: {
  readonly records: readonly AnimeDetailRecord[];
  readonly identitiesByAniListId: ReadonlyMap<number, ResolvedAnimeIdentity>;
  readonly identityRevision: number;
  readonly createdAt: string;
  readonly coverage: ProductionCatalogueCoverage;
}): ProductionCatalogueBuildResult {
  if (!Number.isSafeInteger(input.identityRevision) || input.identityRevision < 0) {
    throw new RangeError("identityRevision must be a non-negative safe integer");
  }
  assertTimestamp(input.createdAt, "createdAt");
  const coverage = validateProductionCatalogueCoverage(input.coverage, input.records.length);

  const seenProviderIds = new Set<number>();
  const profiles: ItemProfile[] = [];
  let excludedAdultOrUnknownCount = 0;
  let excludedUnresolvedIdentityCount = 0;

  for (const record of input.records) {
    const providerId = record.identity.anilistId;
    if (!Number.isSafeInteger(providerId) || providerId <= 0) {
      throw new TypeError("Production catalogue record has an invalid AniList ID");
    }
    if (seenProviderIds.has(providerId)) {
      throw new TypeError(`Duplicate AniList record in production catalogue input: ${providerId}`);
    }
    seenProviderIds.add(providerId);

    if (record.adult.value !== false) {
      excludedAdultOrUnknownCount += 1;
      continue;
    }

    const identity = input.identitiesByAniListId.get(providerId);
    if (!identity) {
      excludedUnresolvedIdentityCount += 1;
      continue;
    }

    profiles.push(canonicaliseProfile(buildProductionItemProfile({ record, identity })));
  }

  profiles.sort((a, b) => compareStableText(a.canonicalId, b.canonicalId));
  const canonicalIds = new Set<string>();
  for (const profile of profiles) {
    if (canonicalIds.has(profile.canonicalId)) {
      throw new TypeError(`Multiple production records resolve to the same canonical ID: ${profile.canonicalId}`);
    }
    canonicalIds.add(profile.canonicalId);
  }
  if (profiles.length === 0) {
    throw new TypeError("Cannot create an empty production catalogue generation");
  }

  const canonicalIdByAniListId = new Map(
    [...input.identitiesByAniListId].map(([providerId, identity]) =>
      [providerId, identity.canonicalId] as const,
    ),
  );
  const eligibilityBuild = buildProductionEligibilityMetadataContent({
    records: input.records,
    canonicalIdByAniListId,
    capturedAt: input.createdAt,
  });
  const eligibilityMetadata = [...eligibilityBuild.contentById.values()]
    .sort((left, right) => compareStableText(left.canonicalId, right.canonicalId));

  if (eligibilityMetadata.length !== profiles.length ||
      eligibilityMetadata.some((item, index) => item.canonicalId !== profiles[index]?.canonicalId)) {
    throw new TypeError("Production eligibility metadata must cover every indexed profile exactly once");
  }

  const hashInput = {
    schemaVersion: 3 as const,
    identityRevision: input.identityRevision,
    profileCount: profiles.length,
    coverage,
    profiles,
    eligibilityMetadata,
  };
  const contentSha256 = contentHash(hashInput);
  const snapshot: ProductionCatalogueSnapshot = {
    ...hashInput,
    generationId: `catalogue-${contentSha256.slice(0, 24)}`,
    createdAt: input.createdAt,
    source: {
      provider: "anilist",
      kind: "live-provider-records",
      profileSchemaVersion: 1,
    },
    contentSha256,
  };

  return {
    snapshot: deepFreeze(snapshot),
    diagnostics: {
      inputRecordCount: input.records.length,
      indexedProfileCount: profiles.length,
      excludedAdultOrUnknownCount,
      excludedUnresolvedIdentityCount,
    },
  };
}

/** Fail closed on malformed, reordered, modified or incorrectly hashed snapshots. */
export function validateProductionCatalogueSnapshot(
  snapshot: ProductionCatalogueSnapshot,
): ProductionCatalogueSnapshot {
  if (snapshot.schemaVersion !== 3) throw new TypeError("Unsupported production catalogue snapshot schema");
  if (!/^catalogue-[a-f0-9]{24}$/.test(snapshot.generationId)) {
    throw new TypeError("Production catalogue generation ID is invalid");
  }
  assertTimestamp(snapshot.createdAt, "snapshot createdAt");
  if (!Number.isSafeInteger(snapshot.identityRevision) || snapshot.identityRevision < 0) {
    throw new RangeError("Snapshot identity revision is invalid");
  }
  if (snapshot.source.provider !== "anilist" ||
      snapshot.source.kind !== "live-provider-records" ||
      snapshot.source.profileSchemaVersion !== 1) {
    throw new TypeError("Production catalogue source metadata is invalid");
  }
  if (!Number.isSafeInteger(snapshot.profileCount) ||
      snapshot.profileCount < 1 ||
      snapshot.profileCount !== snapshot.profiles.length) {
    throw new TypeError("Production catalogue profile count does not match its payload");
  }
  if (!Array.isArray(snapshot.eligibilityMetadata) ||
      snapshot.eligibilityMetadata.length !== snapshot.profileCount) {
    throw new TypeError("Production catalogue eligibility metadata count does not match its profiles");
  }
  if (!snapshot.coverage) throw new TypeError("Production catalogue coverage manifest is missing");
  validateProductionCatalogueCoverage(snapshot.coverage, snapshot.coverage.uniqueRecordCount);

  let previousId = "";
  const ids = new Set<string>();
  for (const profile of snapshot.profiles) {
    validateItemProfile(profile);
    if (profile.canonicalId <= previousId) {
      throw new TypeError("Production catalogue profiles must be uniquely sorted by canonical ID");
    }
    previousId = profile.canonicalId;
    if (ids.has(profile.canonicalId)) throw new TypeError("Duplicate canonical profile in production catalogue");
    ids.add(profile.canonicalId);
  }

  const expectedCanonicalIds = snapshot.profiles.map(profile => profile.canonicalId);
  const metadataCanonicalIds = snapshot.eligibilityMetadata.map(item => item.canonicalId);
  if (metadataCanonicalIds.some((id, index) =>
      id !== expectedCanonicalIds[index] ||
      (index > 0 && id <= metadataCanonicalIds[index - 1]))) {
    throw new TypeError("Production eligibility metadata must be uniquely sorted and align with profile identities");
  }

  const recordsById = attachProductionEligibilityMetadataSnapshotId(
    new Map(snapshot.eligibilityMetadata.map(item => [item.canonicalId, item] as const)),
    snapshot.generationId,
  );
  const fields: readonly EligibilityFactField[] = [
    "format", "episodes", "episodeDurationMinutes", "totalRuntimeMinutes",
    "releaseYear", "audioLanguages", "hasDub", "contentTags", "availability",
  ];
  for (const record of snapshot.eligibilityMetadata) {
    if (record.schemaVersion !== 1 ||
        !Number.isFinite(Date.parse(record.capturedAt)) ||
        new Date(record.capturedAt).toISOString() !== record.capturedAt ||
        Date.parse(record.capturedAt) > Date.parse(snapshot.createdAt)) {
      throw new TypeError("Production eligibility metadata schema or capture timestamp is invalid");
    }
    for (const field of fields) {
      if (record.facts[field] !== null && record.facts[field] !== undefined &&
          !record.provenance[field]) {
        throw new TypeError(`Production eligibility fact ${field} is missing source provenance`);
      }
    }
  }
  hydrateCandidateEligibilityMetadata({
    candidateIds: expectedCanonicalIds,
    recordsById,
    catalogueSnapshotId: snapshot.generationId,
    freshnessPolicy: {
      policyVersion: "production-snapshot-validation-v1",
      maxAgeMsByField: {
        format: Number.MAX_SAFE_INTEGER,
        episodes: Number.MAX_SAFE_INTEGER,
        episodeDurationMinutes: Number.MAX_SAFE_INTEGER,
        totalRuntimeMinutes: Number.MAX_SAFE_INTEGER,
        releaseYear: Number.MAX_SAFE_INTEGER,
        releaseStatus: Number.MAX_SAFE_INTEGER,
        audioLanguages: Number.MAX_SAFE_INTEGER,
        hasDub: Number.MAX_SAFE_INTEGER,
        contentTags: Number.MAX_SAFE_INTEGER,
        availability: Number.MAX_SAFE_INTEGER,
      },
    },
    now: snapshot.createdAt,
  });

  const expectedHash = contentHash({
    schemaVersion: snapshot.schemaVersion,
    identityRevision: snapshot.identityRevision,
    profileCount: snapshot.profileCount,
    coverage: snapshot.coverage,
    profiles: snapshot.profiles,
    eligibilityMetadata: snapshot.eligibilityMetadata,
  });
  if (snapshot.contentSha256 !== expectedHash ||
      snapshot.generationId !== `catalogue-${expectedHash.slice(0, 24)}`) {
    throw new TypeError("Production catalogue content hash or generation ID does not match its payload");
  }
  return deepFreeze(snapshot);
}

/** Construct a fresh query index from a validated immutable generation. */
export function createLocalAnimeIndexFromSnapshot(
  snapshot: ProductionCatalogueSnapshot,
  policy?: LocalAnimeIndexPolicy,
): LocalAnimeIndex {
  validateProductionCatalogueSnapshot(snapshot);
  return new LocalAnimeIndex(snapshot.profiles, policy);
}
