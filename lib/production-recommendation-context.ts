import type {
  CanonicalAnimeId,
  ResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import type { ItemProfile } from "./domain/recommendation.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import { LocalAnimeIndex, type LocalAnimeIndexPolicy } from "./local-anime-index.ts";
import {
  validateProductionCatalogueSnapshot,
  type ProductionCatalogueSnapshot,
} from "./production-catalogue-snapshot.ts";
import {
  buildProductionEligibilityMetadata,
  type ProductionEligibilityMetadataBuildResult,
} from "./production-eligibility-metadata.ts";
import {
  hydrateCandidateEligibilityMetadata,
  type EligibilityMetadataFreshnessPolicy,
  type EligibilityMetadataHydrationResult,
  type SourceAttributedEligibilityRecord,
} from "./eligibility-metadata.ts";

export interface ProductionRecommendationCatalogueContext {
  readonly schemaVersion: 1;
  readonly catalogueSnapshotId: string;
  readonly snapshotCreatedAt: string;
  readonly identityRevision: number;
  readonly index: LocalAnimeIndex;
  readonly itemProfilesById: ReadonlyMap<CanonicalAnimeId, ItemProfile>;
  readonly eligibilityMetadataById: ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord>;
  readonly eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy;
  readonly diagnostics: {
    readonly profileCount: number;
    readonly indexedProfileCount: number;
    readonly itemProfileMapCount: number;
    readonly eligibilityMetadata: ProductionEligibilityMetadataBuildResult["diagnostics"];
    readonly eligibilityHydration: EligibilityMetadataHydrationResult["diagnostics"];
  };
}

function profileFactValue(profile: ItemProfile, field: string): string | number | boolean | null {
  const matches = profile.facts.filter(fact => fact.field === field);
  if (matches.length > 1) {
    const values = new Set(matches.map(fact => JSON.stringify(fact.value)));
    if (values.size > 1) throw new TypeError(`Production ItemProfile has conflicting ${field} facts`);
    throw new TypeError(`Production ItemProfile has duplicate ${field} facts`);
  }
  return matches[0]?.value ?? null;
}

function assertEligibilityMatchesProfile(
  profile: ItemProfile,
  metadata: SourceAttributedEligibilityRecord,
  snapshot: ProductionCatalogueSnapshot,
): void {
  if (metadata.canonicalId !== profile.canonicalId ||
      metadata.catalogueSnapshotId !== snapshot.generationId ||
      metadata.capturedAt !== snapshot.createdAt) {
    throw new TypeError("Production eligibility metadata does not match the catalogue generation");
  }
  for (const field of ["format", "episodes", "episodeDurationMinutes", "releaseYear"] as const) {
    const profileValue = profileFactValue(profile, field);
    if (metadata.facts[field] !== profileValue) {
      throw new TypeError(`Production eligibility ${field} does not match its ItemProfile fact`);
    }
  }
}

/**
 * Assemble all catalogue-dependent recommendation inputs from one immutable
 * production generation, using the already-reviewed AniList eligibility
 * adapter and its explicit freshness policy.
 */
export function createProductionRecommendationCatalogueContext(input: {
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly records: readonly AnimeDetailRecord[];
  readonly identitiesByAniListId: ReadonlyMap<number, ResolvedAnimeIdentity>;
  readonly eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy;
  readonly indexPolicy?: LocalAnimeIndexPolicy;
}): ProductionRecommendationCatalogueContext {
  const snapshot = validateProductionCatalogueSnapshot(input.snapshot);
  const canonicalIdByAniListId = new Map<number, CanonicalAnimeId>();
  for (const [providerId, identity] of input.identitiesByAniListId) {
    const anilistIdentifiers = identity.identifiers.filter(item => item.provider === "anilist");
    if (identity.state !== "resolved" || anilistIdentifiers.length !== 1 ||
        anilistIdentifiers[0]?.id !== String(providerId)) {
      throw new TypeError("Production identity map contains an unresolved or mismatched AniList identifier");
    }
    canonicalIdByAniListId.set(providerId, identity.canonicalId);
  }
  const eligibility = buildProductionEligibilityMetadata({
    records: input.records,
    canonicalIdByAniListId,
    catalogueSnapshotId: snapshot.generationId,
    capturedAt: snapshot.createdAt,
  });

  const itemProfilesById = new Map<CanonicalAnimeId, ItemProfile>();
  for (const profile of snapshot.profiles) {
    if (itemProfilesById.has(profile.canonicalId)) {
      throw new TypeError("Production recommendation context contains duplicate canonical ItemProfiles");
    }
    itemProfilesById.set(profile.canonicalId, profile);
    const metadata = eligibility.recordsById.get(profile.canonicalId);
    if (!metadata) {
      throw new TypeError("Production catalogue profile is missing matching eligibility metadata");
    }
    assertEligibilityMatchesProfile(profile, metadata, snapshot);
  }
  if (eligibility.recordsById.size !== snapshot.profileCount ||
      [...eligibility.recordsById.keys()].some(id => !itemProfilesById.has(id))) {
    throw new TypeError("Production eligibility metadata and catalogue profiles have different canonical IDs");
  }

  const freshnessPolicy: EligibilityMetadataFreshnessPolicy = Object.freeze({
    policyVersion: input.eligibilityFreshnessPolicy.policyVersion,
    maxAgeMsByField: Object.freeze({ ...input.eligibilityFreshnessPolicy.maxAgeMsByField }),
  });
  const eligibilityHydration = hydrateCandidateEligibilityMetadata({
    candidateIds: [...itemProfilesById.keys()],
    recordsById: eligibility.recordsById,
    catalogueSnapshotId: snapshot.generationId,
    freshnessPolicy,
    now: snapshot.createdAt,
  });
  const index = new LocalAnimeIndex(snapshot.profiles, input.indexPolicy);
  if (index.size !== snapshot.profileCount || itemProfilesById.size !== snapshot.profileCount) {
    throw new TypeError("Production recommendation context components do not match the same catalogue generation");
  }

  return {
    schemaVersion: 1,
    catalogueSnapshotId: snapshot.generationId,
    snapshotCreatedAt: snapshot.createdAt,
    identityRevision: snapshot.identityRevision,
    index,
    itemProfilesById,
    eligibilityMetadataById: eligibility.recordsById,
    eligibilityFreshnessPolicy: freshnessPolicy,
    diagnostics: {
      profileCount: snapshot.profileCount,
      indexedProfileCount: index.size,
      itemProfileMapCount: itemProfilesById.size,
      eligibilityMetadata: eligibility.diagnostics,
      eligibilityHydration: eligibilityHydration.diagnostics,
    },
  };
}
