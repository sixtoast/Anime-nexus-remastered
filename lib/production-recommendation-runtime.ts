import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { LocalAnimeIndexPolicy } from "./local-anime-index.ts";
import {
  createLocalAnimeIndexFromSnapshot,
  type ProductionCatalogueSnapshot,
} from "./production-catalogue-snapshot.ts";
import { attachProductionEligibilityMetadataSnapshotId } from "./production-eligibility-metadata.ts";
import type { SourceAttributedEligibilityRecord } from "./eligibility-metadata.ts";
import type {
  ActiveProductionCatalogueGeneration,
  PostgresProductionCatalogueRepository,
} from "./postgres-production-catalogue-repository.ts";
import type { ItemProfile } from "./domain/recommendation.ts";

export interface ActiveProductionRecommendationRuntime {
  readonly status: "ready";
  readonly active: ActiveProductionCatalogueGeneration;
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly catalogueSnapshotId: string;
  readonly index: ReturnType<typeof createLocalAnimeIndexFromSnapshot>;
  readonly itemProfilesById: ReadonlyMap<CanonicalAnimeId, ItemProfile>;
  readonly eligibilityMetadataById: ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord>;
  readonly diagnostics: {
    readonly profileCount: number;
    readonly eligibilityMetadataCount: number;
    readonly activationVersion: number;
    readonly identityRevision: number;
  };
}

export type ProductionRecommendationRuntimeResult =
  | { readonly status: "empty"; readonly active: ActiveProductionCatalogueGeneration }
  | { readonly status: "stale"; readonly active: ActiveProductionCatalogueGeneration }
  | ActiveProductionRecommendationRuntime;

/**
 * Assemble the exact read model consumed by recommendAnime from one validated
 * active generation. This deliberately does not choose scoring, list or
 * explanation policies and does not expose an HTTP/API surface.
 */
export async function loadActiveProductionRecommendationRuntime(input: {
  readonly repository: Pick<
    PostgresProductionCatalogueRepository,
    "readActiveGenerationSnapshot"
  >;
  readonly indexPolicy?: LocalAnimeIndexPolicy;
}): Promise<ProductionRecommendationRuntimeResult> {
  const loaded = await input.repository.readActiveGenerationSnapshot();
  if (loaded.status !== "ready") return loaded;

  const { snapshot, active } = loaded;
  if (!active.isCurrent ||
      active.generationId !== snapshot.generationId ||
      active.identityRevision !== snapshot.identityRevision ||
      active.currentIdentityRevision !== snapshot.identityRevision) {
    throw new TypeError("Active catalogue pointer and snapshot identity revision do not agree");
  }
  const index = createLocalAnimeIndexFromSnapshot(snapshot, input.indexPolicy);
  const itemProfilesById = new Map(
    snapshot.profiles.map(profile => [profile.canonicalId, profile] as const),
  );
  const eligibilityContentById = new Map(
    snapshot.eligibilityMetadata.map(record => [record.canonicalId, record] as const),
  );
  const eligibilityMetadataById = attachProductionEligibilityMetadataSnapshotId(
    eligibilityContentById,
    snapshot.generationId,
  );

  if (index.size !== snapshot.profileCount ||
      itemProfilesById.size !== snapshot.profileCount ||
      eligibilityMetadataById.size !== snapshot.profileCount) {
    throw new TypeError("Active production recommendation runtime has inconsistent catalogue indexes");
  }
  for (const canonicalId of itemProfilesById.keys()) {
    if (!eligibilityMetadataById.has(canonicalId)) {
      throw new TypeError("Active production recommendation runtime is missing eligibility metadata");
    }
  }

  return {
    status: "ready",
    active,
    snapshot,
    catalogueSnapshotId: snapshot.generationId,
    index,
    itemProfilesById,
    eligibilityMetadataById,
    diagnostics: {
      profileCount: snapshot.profileCount,
      eligibilityMetadataCount: eligibilityMetadataById.size,
      activationVersion: active.activationVersion,
      identityRevision: active.currentIdentityRevision,
    },
  };
}
