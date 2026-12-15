import { createHash } from "node:crypto";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import { buildProductionItemProfile } from "./production-item-profile.ts";
import type { ResolvedAnimeIdentity } from "./domain/anime-identity.ts";
import { validateItemProfile, type ItemProfile } from "./domain/recommendation.ts";
import {
  LocalAnimeIndex,
  type LocalAnimeIndexPolicy,
} from "./local-anime-index.ts";

export interface ProductionCatalogueSnapshot {
  readonly schemaVersion: 1;
  readonly generationId: string;
  readonly createdAt: string;
  readonly identityRevision: number;
  readonly source: {
    readonly provider: "anilist";
    readonly kind: "live-provider-records";
    readonly profileSchemaVersion: 1;
  };
  readonly profileCount: number;
  readonly profiles: readonly ItemProfile[];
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
  readonly schemaVersion: 1;
  readonly identityRevision: number;
  readonly profileCount: number;
  readonly profiles: readonly ItemProfile[];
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
}): ProductionCatalogueBuildResult {
  if (!Number.isSafeInteger(input.identityRevision) || input.identityRevision < 0) {
    throw new RangeError("identityRevision must be a non-negative safe integer");
  }
  assertTimestamp(input.createdAt, "createdAt");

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

  const hashInput = {
    schemaVersion: 1 as const,
    identityRevision: input.identityRevision,
    profileCount: profiles.length,
    profiles,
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
  if (snapshot.schemaVersion !== 1) throw new TypeError("Unsupported production catalogue snapshot schema");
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

  const expectedHash = contentHash({
    schemaVersion: snapshot.schemaVersion,
    identityRevision: snapshot.identityRevision,
    profileCount: snapshot.profileCount,
    profiles: snapshot.profiles,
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
