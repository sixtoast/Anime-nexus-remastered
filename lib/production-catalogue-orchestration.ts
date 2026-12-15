import { createProviderIdentifier, providerIdentifierKey, type ResolvedAnimeIdentity } from "./domain/anime-identity.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import type {
  AnimeIdentityRepository,
  ResolvedAnimeIdentityBatch,
} from "./anime-identity-repository.ts";
import {
  buildProductionCatalogueSnapshot,
  validateProductionCatalogueSnapshot,
  type ProductionCatalogueBuildDiagnostics,
  type ProductionCatalogueCoverage,
  type ProductionCatalogueSnapshot,
} from "./production-catalogue-snapshot.ts";
import {
  PostgresProductionCatalogueRepository,
  type ActiveProductionCatalogueGeneration,
} from "./postgres-production-catalogue-repository.ts";

export interface ProductionCatalogueBuildInput {
  readonly records: readonly AnimeDetailRecord[];
  readonly identityRepository: Pick<AnimeIdentityRepository, "readResolvedIdentities">;
  readonly coverage: ProductionCatalogueCoverage;
  readonly createdAt?: string;
}

export interface ProductionCataloguePreviewResult {
  readonly previewOnly: true;
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly diagnostics: ProductionCatalogueBuildDiagnostics & {
    readonly generationId: string;
    readonly contentSha256: string;
    readonly identityRevision: number;
    /** This only describes the configured windows; it is never an exhaustive-catalogue claim. */
    readonly configuredWindows: "fetched-through-end" | "truncated-at-window";
    readonly truncatedSliceCount: number;
  };
}

export interface BuildAndActivateProductionCatalogueInput extends ProductionCatalogueBuildInput {
  readonly catalogueRepository: Pick<
    PostgresProductionCatalogueRepository,
    "persistGeneration" | "readActiveGeneration" | "activateGeneration"
  >;
}

export interface BuildAndActivateProductionCatalogueResult {
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly diagnostics: ProductionCatalogueBuildDiagnostics;
  readonly activation: ActiveProductionCatalogueGeneration;
}

async function buildFromIdentitySnapshot(
  input: ProductionCatalogueBuildInput,
): Promise<{
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly diagnostics: ProductionCatalogueBuildDiagnostics;
}> {
  if (input.records.length === 0) {
    throw new TypeError("Cannot build a production catalogue from an empty record batch");
  }

  const seenAniListIds = new Set<number>();
  const identifiers = input.records.map(record => {
    const id = record.identity.anilistId;
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new TypeError("Production catalogue input contains an invalid AniList ID");
    }
    if (seenAniListIds.has(id)) {
      throw new TypeError(`Duplicate AniList record in production catalogue input: ${id}`);
    }
    seenAniListIds.add(id);
    return createProviderIdentifier("anilist", id);
  });

  // One repository call gives all assignments and identities at the same revision.
  const identityBatch: ResolvedAnimeIdentityBatch =
    await input.identityRepository.readResolvedIdentities(identifiers);
  const identityByCanonicalId = new Map<string, ResolvedAnimeIdentity>(
    identityBatch.identities.map(identity => [identity.canonicalId, identity]),
  );
  const assignmentByProviderKey = new Map(
    identityBatch.assignments.map(assignment => [
      providerIdentifierKey(assignment.identifier),
      assignment.canonicalId,
    ]),
  );

  const identitiesByAniListId = new Map<number, ResolvedAnimeIdentity>();
  for (const id of seenAniListIds) {
    const identifier = createProviderIdentifier("anilist", id);
    const canonicalId = assignmentByProviderKey.get(providerIdentifierKey(identifier));
    if (!canonicalId) continue;
    const identity = identityByCanonicalId.get(canonicalId);
    if (!identity) {
      throw new TypeError("Identity repository returned an assignment without its resolved canonical identity");
    }
    identitiesByAniListId.set(id, identity);
  }

  const built = buildProductionCatalogueSnapshot({
    records: input.records,
    identitiesByAniListId,
    identityRevision: identityBatch.revision,
    createdAt: input.createdAt ?? new Date().toISOString(),
    coverage: input.coverage,
  });
  return {
    snapshot: validateProductionCatalogueSnapshot(built.snapshot),
    diagnostics: built.diagnostics,
  };
}

/**
 * Build and validate a content-addressed schema-v3 generation without
 * persistence or activation. This is the safe preview boundary for a future
 * explicitly approved ingestion job.
 */
export async function previewProductionCatalogue(
  input: ProductionCatalogueBuildInput,
): Promise<ProductionCataloguePreviewResult> {
  const built = await buildFromIdentitySnapshot(input);
  const truncatedSliceCount = built.snapshot.coverage.slices.filter(
    slice => slice.hasMoreBeyondWindow,
  ).length;
  return {
    previewOnly: true,
    snapshot: built.snapshot,
    diagnostics: {
      ...built.diagnostics,
      generationId: built.snapshot.generationId,
      contentSha256: built.snapshot.contentSha256,
      identityRevision: built.snapshot.identityRevision,
      configuredWindows: truncatedSliceCount === 0
        ? "fetched-through-end"
        : "truncated-at-window",
      truncatedSliceCount,
    },
  };
}

/**
 * Build a live production catalogue against one consistent identity snapshot,
 * persist the immutable generation, and activate it with revision + pointer CAS.
 *
 * Provider records are supplied by the caller (for example, a bounded catalogue
 * ingestion job). This function deliberately does not crawl AniList, mint or
 * mutate identities, or perform retries that could hide a revision conflict.
 */
export async function buildAndActivateProductionCatalogue(
  input: BuildAndActivateProductionCatalogueInput,
): Promise<BuildAndActivateProductionCatalogueResult> {
  const built = await buildFromIdentitySnapshot(input);

  // Persist first. An unactivated generation is safe and remains available for audit
  // if a concurrent identity or active-pointer update causes CAS to reject activation.
  const persisted = await input.catalogueRepository.persistGeneration(built.snapshot);
  const activeBeforeActivation = await input.catalogueRepository.readActiveGeneration();
  const activation = await input.catalogueRepository.activateGeneration({
    generationId: persisted.generationId,
    expectedActiveGenerationId: activeBeforeActivation.generationId,
    expectedIdentityRevision: built.snapshot.identityRevision,
  });

  return {
    snapshot: persisted,
    diagnostics: built.diagnostics,
    activation,
  };
}
