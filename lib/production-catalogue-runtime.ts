import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  attachProductionEligibilityMetadataSnapshotId,
  type ProductionEligibilityMetadataContentRecord,
} from "./production-eligibility-metadata.ts";
import type { SourceAttributedEligibilityRecord } from "./eligibility-metadata.ts";
import {
  createLocalAnimeIndexFromSnapshot,
  validateProductionCatalogueSnapshot,
  type ProductionCatalogueSnapshot,
} from "./production-catalogue-snapshot.ts";
import type { ItemProfile } from "./domain/recommendation.ts";
import type { LocalAnimeIndex, LocalAnimeIndexPolicy } from "./local-anime-index.ts";

export interface ProductionCatalogueRuntimeContext {
  readonly generationId: string;
  readonly identityRevision: number;
  readonly profileCount: number;
  readonly index: LocalAnimeIndex;
  readonly itemProfilesById: ReadonlyMap<CanonicalAnimeId, ItemProfile>;
  readonly eligibilityMetadataById: ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord>;
}

/**
 * Materialise every recommendation-facing catalogue structure from one
 * validated immutable generation. No provider records or external IDs are
 * needed after the snapshot has been built.
 */
export function createProductionCatalogueRuntimeContext(
  input: ProductionCatalogueSnapshot,
  policy?: LocalAnimeIndexPolicy,
): ProductionCatalogueRuntimeContext {
  const snapshot = validateProductionCatalogueSnapshot(input);
  const itemProfilesById = new Map(
    snapshot.profiles.map(profile => [profile.canonicalId, profile] as const),
  );
  const eligibilityContentById = new Map<CanonicalAnimeId, ProductionEligibilityMetadataContentRecord>(
    snapshot.eligibilityMetadata.map(record => [record.canonicalId, record] as const),
  );
  const eligibilityMetadataById = attachProductionEligibilityMetadataSnapshotId(
    eligibilityContentById,
    snapshot.generationId,
  );

  if (itemProfilesById.size !== snapshot.profileCount ||
      eligibilityMetadataById.size !== snapshot.profileCount ||
      snapshot.profiles.some(profile =>
        !eligibilityMetadataById.has(profile.canonicalId) ||
        !itemProfilesById.has(profile.canonicalId),
      )) {
    throw new TypeError("Production runtime context profile and eligibility identities do not reconcile");
  }

  return {
    generationId: snapshot.generationId,
    identityRevision: snapshot.identityRevision,
    profileCount: snapshot.profileCount,
    index: createLocalAnimeIndexFromSnapshot(snapshot, policy),
    itemProfilesById,
    eligibilityMetadataById,
  };
}
