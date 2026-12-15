import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { ItemProfile } from "./domain/recommendation.ts";
import type { ProductionCatalogueSnapshot } from "./production-catalogue-snapshot.ts";
import { LocalAnimeIndex, type LocalAnimeIndexPolicy } from "./local-anime-index.ts";
import {
  buildProductionEligibilityMetadata,
  type ProductionEligibilityMetadataBuildResult,
} from "./production-eligibility-metadata.ts";
import {
  hydrateCandidateEligibilityMetadata,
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
  readonly diagnostics: {
    readonly profileCount: number;
    readonly indexedProfileCount: number;
    readonly itemProfileMapCount: number;
    readonly eligibilityMetadata: ProductionEligibilityMetadataBuildResult["diagnostics"];
    readonly eligibilityHydration: ReturnType<typeof hydrateCandidateEligibilityMetadata>["diagnostics"];
  };
}

/**
 * Assemble all catalogue-dependent recommendation inputs from one validated
 * immutable production generation. The returned IDs and snapshot marker are
 * therefore aligned; benchmark snapshots are not accepted by this contract.
 */
export function createProductionRecommendationCatalogueContext(
  snapshotInput: ProductionCatalogueSnapshot,
  indexPolicy?: LocalAnimeIndexPolicy,
): ProductionRecommendationCatalogueContext {
  // This validates and deep-freezes the generation before any of its parts
  // are assembled into recommendation inputs.
  const eligibility = buildProductionEligibilityMetadata(snapshotInput);
  const snapshot = snapshotInput;
  const itemProfilesById = new Map<CanonicalAnimeId, ItemProfile>();
  for (const profile of snapshot.profiles) {
    if (itemProfilesById.has(profile.canonicalId)) {
      throw new TypeError("Production recommendation context contains duplicate canonical ItemProfiles");
    }
    itemProfilesById.set(profile.canonicalId, profile);
  }

  const eligibilityHydration = hydrateCandidateEligibilityMetadata({
    candidateIds: [...itemProfilesById.keys()],
    recordsById: eligibility.recordsById,
    catalogueSnapshotId: snapshot.generationId,
    now: snapshot.createdAt,
  });
  const index = new LocalAnimeIndex(snapshot.profiles, indexPolicy);
  if (index.size !== snapshot.profileCount ||
      itemProfilesById.size !== snapshot.profileCount ||
      eligibility.recordsById.size !== snapshot.profileCount) {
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
    diagnostics: {
      profileCount: snapshot.profileCount,
      indexedProfileCount: index.size,
      itemProfileMapCount: itemProfilesById.size,
      eligibilityMetadata: eligibility.diagnostics,
      eligibilityHydration: eligibilityHydration.diagnostics,
    },
  };
}
