import { createHash } from "node:crypto";
import { createCanonicalAnimeId, createProviderIdentifier, type CanonicalAnimeId, type ProviderIdentifier } from "./domain/anime-identity.ts";

export const ANILIST_BENCHMARK_ENDPOINT = "https://graphql.anilist.co";
export const ANILIST_BENCHMARK_DOCUMENTATION = [
  "https://docs.anilist.co/guide/graphql/queries/media",
  "https://docs.anilist.co/guide/graphql/pagination",
  "https://docs.anilist.co/guide/rate-limiting",
] as const;
const ANILIST_BENCHMARK_MEDIA_FIELDS = `
  id idMal title { userPreferred english romaji native } description
  format status season seasonYear startDate { year } episodes duration genres
  averageScore popularity favourites isAdult
  tags { id name category rank isGeneralSpoiler isMediaSpoiler isAdult }
  relations { edges { relationType node { id } } }
  siteUrl updatedAt
`;
export const ANILIST_BENCHMARK_QUERY = `
query AnimeNexusBenchmarkCatalogue($page: Int!, $perPage: Int!, $sort: [MediaSort!]!) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { currentPage hasNextPage }
    media(type: ANIME, isAdult: false, sort: $sort) {
      ${ANILIST_BENCHMARK_MEDIA_FIELDS}
    }
  }
}`;
export const ANILIST_BENCHMARK_QUERY_WITH_IDS = `
query AnimeNexusBenchmarkCatalogueWithIds($page: Int!, $perPage: Int!, $sort: [MediaSort!]!, $ids: [Int!]!) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { currentPage hasNextPage }
    media(type: ANIME, isAdult: false, id_in: $ids, sort: $sort) {
      ${ANILIST_BENCHMARK_MEDIA_FIELDS}
    }
  }
}`;

export type AniListBenchmarkSort = "POPULARITY_DESC" | "SCORE_DESC" | "ID_DESC";

export function buildAniListBenchmarkRequest(input: {
  readonly page: number;
  readonly perPage: number;
  readonly sort: AniListBenchmarkSort;
  readonly ids?: readonly number[];
}): {
  readonly query: string;
  readonly variables: {
    readonly page: number;
    readonly perPage: number;
    readonly sort: readonly AniListBenchmarkSort[];
    readonly ids?: readonly number[];
  };
} {
  if (!Number.isSafeInteger(input.page) || input.page < 1) {
    throw new RangeError("AniList page must be a positive safe integer");
  }
  if (!Number.isSafeInteger(input.perPage) || input.perPage < 1 || input.perPage > 50) {
    throw new RangeError("AniList perPage must be an integer from 1 to 50");
  }
  const ids = input.ids;
  if (ids !== undefined && (
    ids.length === 0 || ids.length > 50 ||
    ids.some(id => !Number.isSafeInteger(id) || id <= 0) ||
    new Set(ids).size !== ids.length
  )) {
    throw new TypeError("Filtered AniList requests require 1 to 50 unique positive IDs");
  }
  return {
    query: ids === undefined ? ANILIST_BENCHMARK_QUERY : ANILIST_BENCHMARK_QUERY_WITH_IDS,
    variables: {
      page: input.page,
      perPage: input.perPage,
      sort: [input.sort],
      ...(ids === undefined ? {} : { ids: [...ids] }),
    },
  };
}
export interface AniListBenchmarkMedia {
  readonly id: number; readonly idMal: number | null;
  readonly title: { readonly userPreferred?: string | null; readonly english?: string | null; readonly romaji?: string | null; readonly native?: string | null } | null;
  readonly description?: string | null;
  readonly format: string | null; readonly status: string | null; readonly season: string | null; readonly seasonYear: number | null; readonly startDate: { readonly year: number | null } | null;
  readonly episodes: number | null; readonly duration: number | null; readonly genres: readonly (string | null)[] | null;
  readonly averageScore: number | null; readonly popularity: number | null; readonly favourites: number | null; readonly isAdult: boolean | null;
  readonly tags: readonly ({ readonly id: number; readonly name: string; readonly category: string | null; readonly rank: number | null; readonly isGeneralSpoiler: boolean | null; readonly isMediaSpoiler: boolean | null; readonly isAdult: boolean | null } | null)[] | null;
  readonly relations: { readonly edges: readonly ({ readonly relationType: string | null; readonly node: { readonly id: number } | null } | null)[] | null } | null;
  readonly siteUrl: string | null; readonly updatedAt: number | null;
}
export interface AniListBenchmarkSliceInput {
  readonly id: string; readonly sort: AniListBenchmarkSort; readonly perPage: number;
  readonly pagesRequested: number; readonly pagesFetched: number; readonly hasNextPage: boolean;
  readonly records: readonly AniListBenchmarkMedia[];
}
export interface AniListBenchmarkItem {
  readonly benchmarkEntityId: CanonicalAnimeId; readonly providerIdentifier: ProviderIdentifier; readonly malId: number | null;
  readonly titles: { readonly preferred: string | null; readonly english: string | null; readonly romaji: string | null; readonly native: string | null };
  readonly description: string | null;
  readonly format: string | null; readonly status: string | null; readonly season: string | null; readonly seasonYear: number | null;
  readonly releaseYear: number | null;
  readonly episodes: number | null; readonly episodeDurationMinutes: number | null; readonly genres: readonly string[] | null;
  readonly averageScore: number | null; readonly popularity: number | null; readonly favourites: number | null;
  readonly tags: AniListBenchmarkMedia["tags"];
  readonly relations: readonly { readonly relationType: string; readonly relatedProviderIdentifier: ProviderIdentifier }[] | null;
  readonly sourceUrl: string; readonly providerUpdatedAt: number | null; readonly capturedAt: string;
}
export interface AniListBenchmarkSnapshot {
  readonly schemaVersion: 2; readonly snapshotId: string; readonly capturedAt: string; readonly asOfDate: string;
  readonly source: { readonly provider: "anilist"; readonly endpoint: typeof ANILIST_BENCHMARK_ENDPOINT; readonly querySha256: string; readonly documentation: typeof ANILIST_BENCHMARK_DOCUMENTATION };
  readonly selection: { readonly mediaType: "ANIME"; readonly adultPolicy: "exclude-true-and-unknown"; readonly pagesPerSliceLimit: number;
    readonly slices: readonly { readonly id: string; readonly sort: AniListBenchmarkSort; readonly perPage: number; readonly pagesRequested: number; readonly pagesFetched: number; readonly hasNextPage: boolean; readonly itemCount: number }[] };
  readonly items: readonly AniListBenchmarkItem[];
}
function sha256(value: string): string { return createHash("sha256").update(value).digest("hex"); }
export const ANILIST_BENCHMARK_QUERY_SHA256 = sha256(JSON.stringify({
  catalogue: ANILIST_BENCHMARK_QUERY,
  requiredIds: ANILIST_BENCHMARK_QUERY_WITH_IDS,
}));
function validTimestamp(value: string): boolean { return Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value; }

function snapshotFingerprint(input: {
  readonly capturedAt: string;
  readonly asOfDate: string;
  readonly querySha256: string;
  readonly pagesPerSliceLimit: number;
  readonly slices: AniListBenchmarkSnapshot["selection"]["slices"];
  readonly items: readonly AniListBenchmarkItem[];
}): string {
  return sha256(JSON.stringify({
    schemaVersion: 2,
    capturedAt: input.capturedAt,
    asOfDate: input.asOfDate,
    source: {
      provider: "anilist",
      endpoint: ANILIST_BENCHMARK_ENDPOINT,
      querySha256: input.querySha256,
    },
    selection: {
      mediaType: "ANIME",
      adultPolicy: "exclude-true-and-unknown",
      pagesPerSliceLimit: input.pagesPerSliceLimit,
      slices: input.slices,
    },
    items: input.items,
  })).slice(0, 16);
}

/** Stable benchmark-only identity; never use it in production profiles or persistence. */
export function createBenchmarkEntityId(anilistId: number): CanonicalAnimeId {
  if (!Number.isSafeInteger(anilistId) || anilistId <= 0) throw new RangeError("AniList ID must be a positive safe integer");
  return createCanonicalAnimeId(`bench-anilist-${sha256(`anilist:${anilistId}`).slice(0, 32)}`);
}
function mapMedia(media: AniListBenchmarkMedia, capturedAt: string): AniListBenchmarkItem {
  if (!Number.isSafeInteger(media.id) || media.id <= 0) throw new TypeError("Snapshot media has an invalid AniList ID");
  if (media.isAdult !== false) throw new TypeError(`AniList record ${media.id} is adult or has unknown adult status`);
  const preferred = media.title?.userPreferred ?? media.title?.english ?? media.title?.romaji ?? null;
  return {
    benchmarkEntityId: createBenchmarkEntityId(media.id),
    providerIdentifier: createProviderIdentifier("anilist", media.id), malId: media.idMal,
    titles: { preferred, english: media.title?.english ?? null, romaji: media.title?.romaji ?? null, native: media.title?.native ?? null },
    description: media.description ?? null,
    format: media.format, status: media.status, season: media.season, seasonYear: media.seasonYear, releaseYear: media.startDate?.year ?? null,
    episodes: media.episodes, episodeDurationMinutes: media.duration, genres: media.genres ? media.genres.filter((genre): genre is string => typeof genre === "string") : null,
    averageScore: media.averageScore, popularity: media.popularity, favourites: media.favourites,
    tags: media.tags ? media.tags.filter((tag): tag is NonNullable<typeof tag> => tag !== null).map(tag => ({ ...tag })) : null,
    relations: media.relations?.edges ? media.relations.edges.flatMap(edge =>
      edge?.relationType && edge.node
        ? [{ relationType: edge.relationType, relatedProviderIdentifier: createProviderIdentifier("anilist", edge.node.id) }]
        : [],
    ) : media.relations ? [] : null,
    sourceUrl: media.siteUrl ?? `https://anilist.co/anime/${media.id}`, providerUpdatedAt: media.updatedAt, capturedAt,
  };
}
/**
 * Replaces discovery-slice copies with one canonical provider response per AniList ID.
 * This prevents mutable fields returned at different times by overlapping sort queries
 * from being mixed into a single frozen snapshot.
 */
export function applyCanonicalAniListBenchmarkRecords(
  slices: readonly AniListBenchmarkSliceInput[],
  canonicalRecords: readonly AniListBenchmarkMedia[],
): AniListBenchmarkSliceInput[] {
  const expectedIds = new Set(slices.flatMap(slice => slice.records.map(record => record.id)));
  const canonicalById = new Map<number, AniListBenchmarkMedia>();
  for (const record of canonicalRecords) {
    if (!Number.isSafeInteger(record.id) || record.id <= 0) {
      throw new TypeError("Canonical AniList records must have positive safe integer IDs");
    }
    if (canonicalById.has(record.id)) {
      throw new TypeError(`Canonical AniList hydration returned duplicate ID ${record.id}`);
    }
    canonicalById.set(record.id, record);
  }
  const missingIds = [...expectedIds].filter(id => !canonicalById.has(id));
  const unexpectedIds = [...canonicalById.keys()].filter(id => !expectedIds.has(id));
  if (missingIds.length || unexpectedIds.length || canonicalById.size !== expectedIds.size) {
    throw new TypeError([
      "Canonical AniList hydration did not match the discovered catalogue IDs",
      missingIds.length ? `missing IDs: ${missingIds.join(", ")}` : "",
      unexpectedIds.length ? `unexpected IDs: ${unexpectedIds.join(", ")}` : "",
    ].filter(Boolean).join("; "));
  }
  return slices.map(slice => ({
    ...slice,
    records: slice.records.map(record => {
      const canonical = canonicalById.get(record.id);
      if (!canonical) throw new Error(`Canonical AniList record ${record.id} was not hydrated`);
      return canonical;
    }),
  }));
}

export function createAniListBenchmarkSnapshot(input: {
  readonly capturedAt: string; readonly pagesPerSliceLimit: number; readonly slices: readonly AniListBenchmarkSliceInput[];
}): AniListBenchmarkSnapshot {
  if (!validTimestamp(input.capturedAt)) throw new TypeError("capturedAt must be a canonical ISO timestamp");
  if (!Number.isInteger(input.pagesPerSliceLimit) || input.pagesPerSliceLimit < 1 || input.pagesPerSliceLimit > 100) throw new RangeError("pagesPerSliceLimit must be between 1 and 100");
  if (!input.slices.length) throw new TypeError("At least one catalogue slice is required");
  const seenSlices = new Set<string>(); const itemsById = new Map<number, AniListBenchmarkItem>();
  const slices = input.slices.map(slice => {
    if (!slice.id.trim() || seenSlices.has(slice.id)) throw new TypeError("Slice IDs must be unique and non-empty");
    seenSlices.add(slice.id);
    if (!Number.isInteger(slice.perPage) || slice.perPage < 1 || slice.perPage > 50) throw new RangeError("AniList perPage must be between 1 and 50");
    if (!Number.isInteger(slice.pagesRequested) || slice.pagesRequested < 1 || slice.pagesRequested > input.pagesPerSliceLimit) throw new RangeError("pagesRequested is outside the configured slice limit");
    if (!Number.isInteger(slice.pagesFetched) || slice.pagesFetched < 1 || slice.pagesFetched !== slice.pagesRequested) throw new RangeError("pagesRequested must equal the number of pagesFetched");
    if (slice.records.length > slice.pagesFetched * slice.perPage) throw new RangeError("Slice record count exceeds the fetched page capacity");
    if (slice.hasNextPage && slice.pagesFetched !== input.pagesPerSliceLimit) throw new TypeError("A slice may report hasNextPage only when its configured page limit was reached");
    const sliceProviderIds = new Set<number>();
    for (const record of slice.records) {
      if (sliceProviderIds.has(record.id)) throw new TypeError(`AniList ID ${record.id} appeared more than once within slice ${slice.id}`);
      sliceProviderIds.add(record.id);
      const mapped = mapMedia(record, input.capturedAt);
      const existing = itemsById.get(record.id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(mapped)) {
        throw new TypeError(`AniList record ${record.id} changed between catalogue slices; refusing to mix provider states`);
      }
      if (!existing) itemsById.set(record.id, mapped);
    }
    return { id: slice.id, sort: slice.sort, perPage: slice.perPage, pagesRequested: slice.pagesRequested,
      pagesFetched: slice.pagesFetched, hasNextPage: slice.hasNextPage, itemCount: slice.records.length };
  });
  const items = [...itemsById.values()].sort((a,b) => Number(a.providerIdentifier.id)-Number(b.providerIdentifier.id));
  const asOfDate = input.capturedAt.slice(0,10); const querySha256 = ANILIST_BENCHMARK_QUERY_SHA256;
  const snapshot: AniListBenchmarkSnapshot = {
    schemaVersion: 2,
    snapshotId: `anilist-${asOfDate}-${snapshotFingerprint({
      capturedAt: input.capturedAt,
      asOfDate,
      querySha256,
      pagesPerSliceLimit: input.pagesPerSliceLimit,
      slices,
      items,
    })}`,
    capturedAt: input.capturedAt,
    asOfDate,
    source: { provider: "anilist", endpoint: ANILIST_BENCHMARK_ENDPOINT, querySha256, documentation: ANILIST_BENCHMARK_DOCUMENTATION },
    selection: { mediaType: "ANIME", adultPolicy: "exclude-true-and-unknown", pagesPerSliceLimit: input.pagesPerSliceLimit, slices },
    items,
  };
  validateAniListBenchmarkSnapshot(snapshot);
  return snapshot;
}
export function validateAniListBenchmarkSnapshot(snapshot: AniListBenchmarkSnapshot): void {
  if (!snapshot || typeof snapshot !== "object") throw new TypeError("Snapshot must be an object");
  if (snapshot.schemaVersion !== 2) throw new TypeError("Unsupported AniList benchmark snapshot schema");
  if (!snapshot.snapshotId.trim() || !validTimestamp(snapshot.capturedAt)) throw new TypeError("Snapshot ID and canonical capture timestamp are required");
  if (snapshot.asOfDate !== snapshot.capturedAt.slice(0,10)) throw new TypeError("Snapshot as-of date does not match capturedAt");
  if (snapshot.source.provider !== "anilist" || snapshot.source.endpoint !== ANILIST_BENCHMARK_ENDPOINT ||
      snapshot.source.querySha256 !== ANILIST_BENCHMARK_QUERY_SHA256) {
    throw new TypeError("Snapshot source or query fingerprint is invalid");
  }
  if (snapshot.selection.mediaType !== "ANIME" || snapshot.selection.adultPolicy !== "exclude-true-and-unknown") {
    throw new TypeError("Snapshot selection policy is invalid");
  }
  if (!Number.isInteger(snapshot.selection.pagesPerSliceLimit) ||
      snapshot.selection.pagesPerSliceLimit < 1 || snapshot.selection.pagesPerSliceLimit > 100) {
    throw new TypeError("Snapshot page-depth limit is invalid");
  }
  if (!Array.isArray(snapshot.selection.slices) || snapshot.selection.slices.length === 0) {
    throw new TypeError("Snapshot must contain at least one catalogue slice");
  }
  const sliceIds = new Set<string>();
  let declaredRecordCount = 0;
  for (const slice of snapshot.selection.slices) {
    if (!slice || typeof slice.id !== "string" || !slice.id.trim() || sliceIds.has(slice.id)) {
      throw new TypeError("Snapshot slice IDs must be unique and non-empty");
    }
    sliceIds.add(slice.id);
    if (!["POPULARITY_DESC", "SCORE_DESC", "ID_DESC"].includes(slice.sort)) {
      throw new TypeError("Snapshot slice sort is invalid");
    }
    if (!Number.isInteger(slice.perPage) || slice.perPage < 1 || slice.perPage > 50 ||
        !Number.isInteger(slice.pagesRequested) || slice.pagesRequested < 1 ||
        slice.pagesRequested > snapshot.selection.pagesPerSliceLimit ||
        !Number.isInteger(slice.pagesFetched) || slice.pagesFetched < 1 ||
        slice.pagesFetched !== slice.pagesRequested || slice.pagesRequested > snapshot.selection.pagesPerSliceLimit ||
        typeof slice.hasNextPage !== "boolean" ||
        (slice.hasNextPage && slice.pagesFetched !== snapshot.selection.pagesPerSliceLimit) ||
        !Number.isSafeInteger(slice.itemCount) || slice.itemCount < 0 ||
        slice.itemCount > slice.pagesFetched * slice.perPage) {
      throw new TypeError("Snapshot slice pagination or item-count metadata is invalid");
    }
    declaredRecordCount += slice.itemCount;
  }
  if (!Array.isArray(snapshot.items) || declaredRecordCount < snapshot.items.length) {
    throw new TypeError("Snapshot slice counts cannot account for the unique catalogue items");
  }
  const ids = new Set<string>();
  for (const item of snapshot.items) {
    const id = item.providerIdentifier.id;
    if (item.providerIdentifier.provider !== "anilist" || ids.has(id)) throw new TypeError("Snapshot provider identifiers must be unique AniList IDs");
    ids.add(id);
    if (item.benchmarkEntityId !== createBenchmarkEntityId(Number(id))) throw new TypeError("Benchmark entity ID does not match the provider-only benchmark identity");
    if (item.capturedAt !== snapshot.capturedAt) throw new TypeError("Item capture time must match the frozen snapshot capture time");
    if (item.description !== null && typeof item.description !== "string") throw new TypeError("Snapshot item description must be a string or null");
  }
  const expectedId = `anilist-${snapshot.asOfDate}-${snapshotFingerprint({
    capturedAt: snapshot.capturedAt,
    asOfDate: snapshot.asOfDate,
    querySha256: snapshot.source.querySha256,
    pagesPerSliceLimit: snapshot.selection.pagesPerSliceLimit,
    slices: snapshot.selection.slices,
    items: snapshot.items,
  })}`;
  if (snapshot.snapshotId !== expectedId) throw new TypeError("Snapshot ID does not match its frozen contents");
}
