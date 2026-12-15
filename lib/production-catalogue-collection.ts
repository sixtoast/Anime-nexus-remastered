import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import {
  AniListProductionCatalogueSource,
  type AniListProductionCatalogueSort,
} from "./anilist-production-catalogue-source.ts";
import {
  getAnimeDetailsBatch,
  type AnimeCatalogueBatchOptions,
  type AnimeCatalogueBatchResult,
} from "./anime-catalogue-batch.ts";
import type {
  ProductionCatalogueCoverage,
  ProductionCatalogueCoverageSlice,
} from "./production-catalogue-snapshot.ts";

const MAX_HYDRATION_BATCH_SIZE = 500;
const DEFAULT_PROVIDER_REQUEST_INTERVAL_MS = 2_100;

export interface ProductionCatalogueDiscoverySlice {
  readonly sort: AniListProductionCatalogueSort;
  readonly pageSize: number;
  readonly maxPages: number;
}

export interface ProductionCatalogueCollectionDiagnostics {
  readonly discoveryObservationCount: number;
  readonly uniqueDiscoveredIdCount: number;
  readonly duplicateObservationCount: number;
  readonly hydratedRecordCount: number;
  readonly slices: readonly ProductionCatalogueCoverageSlice[];
}

export interface ProductionCatalogueCollectionResult {
  readonly records: readonly AnimeDetailRecord[];
  readonly coverage: ProductionCatalogueCoverage;
  readonly diagnostics: ProductionCatalogueCollectionDiagnostics;
}

export class ProductionCatalogueCollectionError extends Error {
  readonly stage: "configuration" | "discovery" | "hydration";
  readonly sort?: AniListProductionCatalogueSort;
  readonly page?: number;
  readonly missingIds?: readonly number[];

  constructor(input: {
    readonly message: string;
    readonly stage: ProductionCatalogueCollectionError["stage"];
    readonly sort?: AniListProductionCatalogueSort;
    readonly page?: number;
    readonly missingIds?: readonly number[];
  }) {
    super(input.message);
    this.name = "ProductionCatalogueCollectionError";
    this.stage = input.stage;
    this.sort = input.sort;
    this.page = input.page;
    this.missingIds = input.missingIds;
  }
}

export interface ProductionCatalogueCollectionInput {
  readonly source: Pick<AniListProductionCatalogueSource, "fetchPage">;
  readonly slices: readonly ProductionCatalogueDiscoverySlice[];
  /** Injection point for tests or a shared provider client. Defaults to exact-ID AniList hydration. */
  readonly hydrateBatch?: (ids: readonly number[]) => Promise<AnimeCatalogueBatchResult>;
  readonly batchOptions?: AnimeCatalogueBatchOptions;
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly now?: () => number;
  /** Delay between the discovery client and hydration client, and between bounded hydration calls. */
  readonly providerRequestIntervalMs?: number;
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function validateSlices(
  slices: readonly ProductionCatalogueDiscoverySlice[],
): ProductionCatalogueDiscoverySlice[] {
  if (!Array.isArray(slices) || slices.length === 0 || slices.length > 3) {
    throw new ProductionCatalogueCollectionError({
      stage: "configuration",
      message: "Production catalogue collection requires one to three discovery slices",
    });
  }
  const seen = new Set<AniListProductionCatalogueSort>();
  const sorted = [...slices].sort((left, right) => left.sort.localeCompare(right.sort));
  for (const slice of sorted) {
    if (!["POPULARITY_DESC", "SCORE_DESC", "ID_DESC"].includes(slice.sort) ||
        seen.has(slice.sort)) {
      throw new ProductionCatalogueCollectionError({
        stage: "configuration",
        message: "Production discovery slices must use unique supported AniList sorts",
      });
    }
    seen.add(slice.sort);
    if (!Number.isSafeInteger(slice.pageSize) || slice.pageSize < 1 || slice.pageSize > 50 ||
        !Number.isSafeInteger(slice.maxPages) || slice.maxPages < 1 || slice.maxPages > 100 ||
        slice.pageSize * slice.maxPages > 5_000) {
      throw new ProductionCatalogueCollectionError({
        stage: "configuration",
        message: `Invalid bounded window for AniList sort ${slice.sort}`,
        sort: slice.sort,
      });
    }
  }
  return sorted;
}

function assertExactHydration(
  result: Extract<AnimeCatalogueBatchResult, { status: "ok" }>,
  requestedIds: readonly number[],
): void {
  if (result.requestedIds.length !== requestedIds.length ||
      result.requestedIds.some((id, index) => id !== requestedIds[index]) ||
      result.records.length !== requestedIds.length) {
    throw new ProductionCatalogueCollectionError({
      stage: "hydration",
      message: "Exact-ID hydration did not return the requested ID list and record count",
    });
  }
  const seen = new Set<number>();
  for (let index = 0; index < result.records.length; index += 1) {
    const id = result.records[index]?.identity.anilistId;
    if (id !== requestedIds[index] || seen.has(id)) {
      throw new ProductionCatalogueCollectionError({
        stage: "hydration",
        message: "Exact-ID hydration returned an unexpected, reordered or duplicate AniList ID",
      });
    }
    seen.add(id);
  }
}

/**
 * Collect a bounded, explicitly scoped AniList discovery cohort and rehydrate
 * its exact unique ID set. This function does not resolve identities, persist
 * a generation or activate the production catalogue.
 */
export async function collectBoundedProductionCatalogue(
  input: ProductionCatalogueCollectionInput,
): Promise<ProductionCatalogueCollectionResult> {
  const slices = validateSlices(input.slices);
  const providerRequestIntervalMs = input.providerRequestIntervalMs ??
    DEFAULT_PROVIDER_REQUEST_INTERVAL_MS;
  if (!Number.isSafeInteger(providerRequestIntervalMs) ||
      providerRequestIntervalMs < 0 || providerRequestIntervalMs > 30_000) {
    throw new ProductionCatalogueCollectionError({
      stage: "configuration",
      message: "providerRequestIntervalMs must be between 0 and 30,000 milliseconds",
    });
  }
  const sleep = input.sleep ?? defaultSleep;
  const now = input.now ?? Date.now;
  let providerBlockedUntilMs = 0;
  const observations: number[] = [];
  const coverageSlices: ProductionCatalogueCoverageSlice[] = [];

  for (const slice of slices) {
    let pagesFetched = 0;
    let recordObservations = 0;
    let hasNextPage = false;
    for (let pageNumber = 1; pageNumber <= slice.maxPages; pageNumber += 1) {
      const result = await input.source.fetchPage({
        page: pageNumber,
        perPage: slice.pageSize,
        sort: slice.sort,
      });
      if (result.status !== "ok") {
        throw new ProductionCatalogueCollectionError({
          stage: "discovery",
          sort: slice.sort,
          page: pageNumber,
          message: `AniList discovery failed for ${slice.sort} page ${pageNumber}: ${result.reason}`,
        });
      }
      const page = result.page;
      if (page.page !== pageNumber || page.perPage !== slice.pageSize ||
          page.sort !== slice.sort || page.records.length > slice.pageSize ||
          (page.hasNextPage && page.records.length !== slice.pageSize)) {
        throw new ProductionCatalogueCollectionError({
          stage: "discovery",
          sort: slice.sort,
          page: pageNumber,
          message: "AniList discovery page metadata does not match the requested slice",
        });
      }
      pagesFetched += 1;
      recordObservations += page.records.length;
      if (page.rateLimit.remaining === 0 && page.rateLimit.resetAt !== null &&
          page.rateLimit.resetAt > 0) {
        providerBlockedUntilMs = Math.max(providerBlockedUntilMs, page.rateLimit.resetAt * 1_000);
      }
      for (const record of page.records) {
        const id = record.identity.anilistId;
        if (!Number.isSafeInteger(id) || id <= 0) {
          throw new ProductionCatalogueCollectionError({
            stage: "discovery",
            sort: slice.sort,
            page: pageNumber,
            message: "AniList discovery returned an invalid media ID",
          });
        }
        observations.push(id);
      }
      hasNextPage = page.hasNextPage;
      if (!hasNextPage) break;
    }
    coverageSlices.push({
      sort: slice.sort,
      pageSize: slice.pageSize,
      maxPages: slice.maxPages,
      pagesFetched,
      recordObservations,
      hasMoreBeyondWindow: hasNextPage,
    });
  }

  const uniqueIds = [...new Set(observations)].sort((left, right) => left - right);
  if (uniqueIds.length === 0) {
    throw new ProductionCatalogueCollectionError({
      stage: "discovery",
      message: "AniList discovery returned no unique anime IDs",
    });
  }

  const hydrateBatch = input.hydrateBatch ?? ((ids: readonly number[]) =>
    getAnimeDetailsBatch(ids, {
      ...input.batchOptions,
      requestDelayMs: input.batchOptions?.requestDelayMs ?? DEFAULT_PROVIDER_REQUEST_INTERVAL_MS,
    }));
  const hydratedRecords: AnimeDetailRecord[] = [];
  for (let offset = 0; offset < uniqueIds.length; offset += MAX_HYDRATION_BATCH_SIZE) {
    const resetDelay = Math.max(0, providerBlockedUntilMs - now());
    const delay = Math.max(providerRequestIntervalMs, resetDelay);
    if (delay > 0) await sleep(delay);
    const requestedIds = uniqueIds.slice(offset, offset + MAX_HYDRATION_BATCH_SIZE);
    const result = await hydrateBatch(requestedIds);
    if (result.status === "not-found") {
      throw new ProductionCatalogueCollectionError({
        stage: "hydration",
        missingIds: result.missingIds,
        message: `Exact-ID AniList hydration could not find ${result.missingIds.length} discovered IDs`,
      });
    }
    if (result.status === "unavailable") {
      throw new ProductionCatalogueCollectionError({
        stage: "hydration",
        message: `Exact-ID AniList hydration failed: ${result.reason}`,
      });
    }
    assertExactHydration(result, requestedIds);
    hydratedRecords.push(...result.records);
  }

  if (hydratedRecords.length !== uniqueIds.length) {
    throw new ProductionCatalogueCollectionError({
      stage: "hydration",
      message: "Hydrated record count does not match the unique discovered AniList ID count",
    });
  }

  const sourceRecordCount = observations.length;
  const uniqueRecordCount = uniqueIds.length;
  const duplicateObservationCount = sourceRecordCount - uniqueRecordCount;
  const coverage: ProductionCatalogueCoverage = {
    provider: "anilist",
    scope: "bounded-discovery-cohort",
    slices: coverageSlices,
    sourceRecordCount,
    uniqueRecordCount,
    duplicateObservationCount,
  };
  return {
    records: hydratedRecords,
    coverage,
    diagnostics: {
      discoveryObservationCount: sourceRecordCount,
      uniqueDiscoveredIdCount: uniqueRecordCount,
      duplicateObservationCount,
      hydratedRecordCount: hydratedRecords.length,
      slices: coverageSlices,
    },
  };
}
