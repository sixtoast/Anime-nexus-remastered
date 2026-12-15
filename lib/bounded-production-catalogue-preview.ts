import type { AnimeIdentityRepository } from "./anime-identity-repository.ts";
import {
  collectBoundedProductionCatalogue,
  type ProductionCatalogueCollectionInput,
  type ProductionCatalogueCollectionDiagnostics,
} from "./production-catalogue-collection.ts";
import {
  previewProductionCatalogue,
  type ProductionCataloguePreviewResult,
} from "./production-catalogue-orchestration.ts";

export interface BoundedProductionCataloguePreviewResult {
  readonly previewOnly: true;
  readonly preview: ProductionCataloguePreviewResult;
  readonly collectionDiagnostics: ProductionCatalogueCollectionDiagnostics;
}

/**
 * Compose bounded AniList discovery, exact-ID hydration and the read-only
 * identity snapshot into one validated catalogue preview.
 *
 * There is deliberately no catalogue repository dependency: this pipeline
 * cannot persist or activate the resulting generation.
 */
export async function previewBoundedProductionCatalogue(input: {
  readonly collection: ProductionCatalogueCollectionInput;
  readonly identityRepository: Pick<AnimeIdentityRepository, "readResolvedIdentities">;
  readonly createdAt?: string;
}): Promise<BoundedProductionCataloguePreviewResult> {
  const collection = await collectBoundedProductionCatalogue(input.collection);
  const preview = await previewProductionCatalogue({
    records: collection.records,
    coverage: collection.coverage,
    identityRepository: input.identityRepository,
    createdAt: input.createdAt,
  });
  return {
    previewOnly: true,
    preview,
    collectionDiagnostics: collection.diagnostics,
  };
}
