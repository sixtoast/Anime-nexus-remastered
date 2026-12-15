import { mapAniListIdentityObservation } from "./domain/anilist-identity.ts";
import type { AniListIdentityEvidence, ProviderMappingStatus } from "./domain/anilist-identity.ts";

export type FactSource = "anilist";
export type FactReliability = "provider-record";

export interface CatalogueFact<T> {
  value: T | null;
  provenance: {
    source: FactSource;
    sourceField: string;
    reliability: FactReliability;
    fetchedAt: string;
  };
}

export interface AnimeDetailRecord {
  identity: {
    /** Assigned by the identity repository; null until persistence is connected. */
    canonicalId: null;
    anilistId: number;
    malId: number | null;
    providerIdentifiers: AniListIdentityEvidence["identifiers"];
    mappingEvidence: AniListIdentityEvidence["evidence"];
    mappingStatus: ProviderMappingStatus;
  };
  titles: {
    preferred: CatalogueFact<string>;
    english: CatalogueFact<string>;
    romaji: CatalogueFact<string>;
    native: CatalogueFact<string>;
  };
  synopsis: CatalogueFact<string>;
  format: CatalogueFact<string>;
  status: CatalogueFact<string>;
  season: CatalogueFact<string>;
  seasonYear: CatalogueFact<number>;
  startDate: CatalogueFact<string>;
  endDate: CatalogueFact<string>;
  episodes: CatalogueFact<number>;
  episodeDurationMinutes: CatalogueFact<number>;
  genres: CatalogueFact<string[]>;
  tags: CatalogueFact<Array<{
    id: number;
    name: string;
    category: string | null;
    rank: number | null;
    isGeneralSpoiler: boolean | null;
    isMediaSpoiler: boolean | null;
    isAdult: boolean | null;
  }>>;
  studios: CatalogueFact<string[]>;
  averageScore: CatalogueFact<number>;
  meanScore: CatalogueFact<number>;
  popularity: CatalogueFact<number>;
  favourites: CatalogueFact<number>;
  adult: CatalogueFact<boolean>;
  providerCoverAccent: CatalogueFact<string>;
  trailer: CatalogueFact<{
    id: string;
    site: string;
    thumbnail: string | null;
  }>;
  relations: CatalogueFact<Array<{
    id: number;
    relationType: string;
    title: string;
    format: string | null;
  }>>;
  recommendations: CatalogueFact<Array<{
    id: number;
    title: string;
    rating: number | null;
  }>>;
  sourceUrl: string;
  fetchedAt: string;
  providerUpdatedAt: number | null;
}

export type AnimeCatalogueResult =
  | { status: "ok"; record: AnimeDetailRecord; cache: "provider-cache" }
  | { status: "not-found" }
  | { status: "unavailable"; reason: "rate-limited" | "provider-error" | "invalid-response" };

interface AniListMedia {
  id: number;
  idMal: number | null;
  title?: { userPreferred?: string | null; english?: string | null; romaji?: string | null; native?: string | null } | null;
  description?: string | null;
  format?: string | null;
  status?: string | null;
  season?: string | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  endDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  episodes?: number | null;
  duration?: number | null;
  genres?: string[] | null;
  tags?: Array<{
    id: number; name: string; category: string | null; rank: number | null;
    isGeneralSpoiler: boolean | null; isMediaSpoiler: boolean | null; isAdult: boolean | null;
  }> | null;
  studios?: { nodes?: Array<{ name: string } | null> } | null;
  averageScore?: number | null;
  meanScore?: number | null;
  popularity?: number | null;
  favourites?: number | null;
  isAdult?: boolean | null;
  coverImage?: { color?: string | null } | null;
  trailer?: { id: string; site: string; thumbnail?: string | null } | null;
  relations?: { edges?: Array<{ relationType: string; node: { id: number; format?: string | null; title?: { userPreferred?: string | null } | null } | null }> } | null;
  recommendations?: { nodes?: Array<{ rating?: number | null; mediaRecommendation?: { id: number; title?: { userPreferred?: string | null } | null } | null }> } | null;
  siteUrl?: string | null;
  updatedAt?: number | null;
}

const MEDIA_QUERY = `
query AnimeNexusDetail($id: Int!) {
  Media(id: $id, type: ANIME) {
    id
    idMal
    title { userPreferred english romaji native }
    description(asHtml: false)
    format
    status
    season
    seasonYear
    startDate { year month day }
    endDate { year month day }
    episodes
    duration
    genres
    tags { id name category rank isGeneralSpoiler isMediaSpoiler isAdult }
    studios(isMain: true) { nodes { name } }
    averageScore
    meanScore
    popularity
    favourites
    isAdult
    coverImage { color }
    trailer { id site thumbnail }
    relations { edges { relationType node { id format title { userPreferred } } } }
    recommendations(sort: RATING_DESC, perPage: 8) {
      nodes { rating mediaRecommendation { id title { userPreferred } } }
    }
    siteUrl
    updatedAt
  }
}
`;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dateValue(value: AniListMedia["startDate"]): string | null {
  if (!value?.year) return null;
  const parts = [value.year, value.month, value.day].filter((part): part is number => typeof part === "number");
  return parts.map((part, index) => index === 0 ? String(part) : String(part).padStart(2, "0")).join("-");
}

function fact<T>(value: T | null | undefined, sourceField: string, fetchedAt: string): CatalogueFact<T> {
  return {
    value: value ?? null,
    provenance: { source: "anilist", sourceField, reliability: "provider-record", fetchedAt },
  };
}

function mapMedia(media: AniListMedia, fetchedAt: string): AnimeDetailRecord {
  const preferred = media.title?.userPreferred ?? media.title?.english ?? media.title?.romaji ?? null;
  const identityObservation = mapAniListIdentityObservation({
    anilistId: media.id,
    malId: media.idMal ?? null,
    observedAt: fetchedAt,
  });
  const relations = (media.relations?.edges ?? []).flatMap((edge) => {
    const node = edge.node;
    const title = node?.title?.userPreferred;
    return node && title ? [{ id: node.id, relationType: edge.relationType, title, format: node.format ?? null }] : [];
  });
  const recommendations = (media.recommendations?.nodes ?? []).flatMap((node) => {
    const item = node.mediaRecommendation;
    const title = item?.title?.userPreferred;
    return item && title ? [{ id: item.id, title, rating: node.rating ?? null }] : [];
  });

  return {
    identity: {
      canonicalId: null,
      anilistId: media.id,
      malId: media.idMal ?? null,
      providerIdentifiers: identityObservation.identifiers,
      mappingEvidence: identityObservation.evidence,
      mappingStatus: identityObservation.mappingStatus,
    },
    titles: {
      preferred: fact(preferred, "Media.title.userPreferred|english|romaji", fetchedAt),
      english: fact(media.title?.english, "Media.title.english", fetchedAt),
      romaji: fact(media.title?.romaji, "Media.title.romaji", fetchedAt),
      native: fact(media.title?.native, "Media.title.native", fetchedAt),
    },
    synopsis: fact(media.description, "Media.description", fetchedAt),
    format: fact(media.format, "Media.format", fetchedAt),
    status: fact(media.status, "Media.status", fetchedAt),
    season: fact(media.season, "Media.season", fetchedAt),
    seasonYear: fact(media.seasonYear, "Media.seasonYear", fetchedAt),
    startDate: fact(dateValue(media.startDate), "Media.startDate", fetchedAt),
    endDate: fact(dateValue(media.endDate), "Media.endDate", fetchedAt),
    episodes: fact(media.episodes, "Media.episodes", fetchedAt),
    episodeDurationMinutes: fact(media.duration, "Media.duration", fetchedAt),
    genres: fact(media.genres, "Media.genres", fetchedAt),
    tags: fact(media.tags?.map((tag) => ({
      id: tag.id, name: tag.name, category: tag.category, rank: tag.rank,
      isGeneralSpoiler: tag.isGeneralSpoiler, isMediaSpoiler: tag.isMediaSpoiler, isAdult: tag.isAdult,
    })), "Media.tags", fetchedAt),
    studios: fact(media.studios?.nodes?.flatMap(studio => studio ? [studio.name] : []), "Media.studios.nodes", fetchedAt),
    averageScore: fact(media.averageScore, "Media.averageScore", fetchedAt),
    meanScore: fact(media.meanScore, "Media.meanScore", fetchedAt),
    popularity: fact(media.popularity, "Media.popularity", fetchedAt),
    favourites: fact(media.favourites, "Media.favourites", fetchedAt),
    adult: fact(media.isAdult, "Media.isAdult", fetchedAt),
    providerCoverAccent: fact(media.coverImage?.color, "Media.coverImage.color", fetchedAt),
    trailer: fact(media.trailer ? {
      id: media.trailer.id, site: media.trailer.site, thumbnail: media.trailer.thumbnail ?? null,
    } : null, "Media.trailer", fetchedAt),
    relations: fact(relations, "Media.relations.edges", fetchedAt),
    recommendations: fact(recommendations, "Media.recommendations.nodes", fetchedAt),
    sourceUrl: media.siteUrl ?? `https://anilist.co/anime/${media.id}`,
    fetchedAt,
    providerUpdatedAt: media.updatedAt ?? null,
  };
}


function isNullableString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === "string";
}
function isNullableNumber(value: unknown): value is number | null | undefined {
  return value === undefined || value === null || (typeof value === "number" && Number.isFinite(value));
}
function isNullableBoolean(value: unknown): value is boolean | null | undefined {
  return value === undefined || value === null || typeof value === "boolean";
}
function isDateObject(value: unknown): boolean {
  return value === undefined || value === null || (
    isObject(value) &&
    isNullableNumber(value.year) && isNullableNumber(value.month) && isNullableNumber(value.day)
  );
}
function isTitleObject(value: unknown): boolean {
  return value === undefined || value === null || (
    isObject(value) &&
    isNullableString(value.userPreferred) && isNullableString(value.english) &&
    isNullableString(value.romaji) && isNullableString(value.native)
  );
}
function isAniListMedia(value: unknown): value is AniListMedia {
  if (!isObject(value) || !Number.isSafeInteger(value.id) || Number(value.id) <= 0) return false;
  if (!("idMal" in value) || !isNullableNumber(value.idMal) || !isTitleObject(value.title) ||
      !isNullableString(value.description) || !isNullableString(value.format) ||
      !isNullableString(value.status) || !isNullableString(value.season) ||
      !isNullableNumber(value.seasonYear) || !isDateObject(value.startDate) ||
      !isDateObject(value.endDate) || !isNullableNumber(value.episodes) ||
      !isNullableNumber(value.duration) || !isNullableString(value.siteUrl) ||
      !isNullableNumber(value.updatedAt) || !isNullableBoolean(value.isAdult)) return false;
  if (value.genres !== undefined && value.genres !== null &&
      (!Array.isArray(value.genres) || !value.genres.every(item => typeof item === "string"))) return false;
  if (value.tags !== undefined && value.tags !== null && (
    !Array.isArray(value.tags) || !value.tags.every(tag =>
      isObject(tag) && Number.isSafeInteger(tag.id) && Number(tag.id) > 0 &&
      typeof tag.name === "string" && "category" in tag && isNullableString(tag.category) &&
      "rank" in tag && isNullableNumber(tag.rank) &&
      "isGeneralSpoiler" in tag && isNullableBoolean(tag.isGeneralSpoiler) &&
      "isMediaSpoiler" in tag && isNullableBoolean(tag.isMediaSpoiler) &&
      "isAdult" in tag && isNullableBoolean(tag.isAdult)
    )
  )) return false;
  if (value.studios !== undefined && value.studios !== null && (
    !isObject(value.studios) ||
    (value.studios.nodes !== undefined && value.studios.nodes !== null &&
      (!Array.isArray(value.studios.nodes) || !value.studios.nodes.every(node =>
        node === null || (isObject(node) && typeof node.name === "string")
      )))
  )) return false;
  if (value.averageScore !== undefined && !isNullableNumber(value.averageScore)) return false;
  if (value.meanScore !== undefined && !isNullableNumber(value.meanScore)) return false;
  if (value.popularity !== undefined && !isNullableNumber(value.popularity)) return false;
  if (value.favourites !== undefined && !isNullableNumber(value.favourites)) return false;
  if (value.coverImage !== undefined && value.coverImage !== null &&
      (!isObject(value.coverImage) || !isNullableString(value.coverImage.color))) return false;
  if (value.trailer !== undefined && value.trailer !== null && (
    !isObject(value.trailer) || typeof value.trailer.id !== "string" ||
    typeof value.trailer.site !== "string" || !isNullableString(value.trailer.thumbnail)
  )) return false;
  if (value.relations !== undefined && value.relations !== null && (
    !isObject(value.relations) ||
    (value.relations.edges !== undefined && value.relations.edges !== null &&
      (!Array.isArray(value.relations.edges) || !value.relations.edges.every(edge =>
        isObject(edge) && typeof edge.relationType === "string" && "node" in edge &&
        (edge.node === null || (isObject(edge.node) &&
          Number.isSafeInteger(edge.node.id) && Number(edge.node.id) > 0 &&
          isNullableString(edge.node.format) && isTitleObject(edge.node.title)))
      )))
  )) return false;
  if (value.recommendations !== undefined && value.recommendations !== null && (
    !isObject(value.recommendations) ||
    (value.recommendations.nodes !== undefined && value.recommendations.nodes !== null &&
      (!Array.isArray(value.recommendations.nodes) || !value.recommendations.nodes.every(node =>
        isObject(node) && isNullableNumber(node.rating) &&
        (node.mediaRecommendation === null || (isObject(node.mediaRecommendation) &&
          Number.isSafeInteger(node.mediaRecommendation.id) && Number(node.mediaRecommendation.id) > 0 &&
          isTitleObject(node.mediaRecommendation.title)))
      )))
  )) return false;
  return true;
}

export type AnimeCatalogueBatchResult =
  | { status: "ok"; records: AnimeDetailRecord[]; requestedIds: number[]; fetchedAt: string }
  | { status: "not-found"; missingIds: number[] }
  | { status: "unavailable"; reason: "rate-limited" | "provider-error" | "invalid-response" };

export interface AnimeCatalogueBatchOptions {
  readonly fetcher?: typeof fetch;
  readonly now?: () => Date;
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly requestDelayMs?: number;
}

const BATCH_MEDIA_QUERY = `
query AnimeNexusProductionBatch($ids: [Int], $perPage: Int!) {
  Page(page: 1, perPage: $perPage) {
    pageInfo { hasNextPage }
    media(id_in: $ids, type: ANIME) {
      id
      idMal
      title { userPreferred english romaji native }
      description(asHtml: false)
      format
      status
      season
      seasonYear
      startDate { year month day }
      endDate { year month day }
      episodes
      duration
      genres
      tags { id name category rank isGeneralSpoiler isMediaSpoiler isAdult }
      studios(isMain: true) { nodes { name } }
      averageScore
      meanScore
      popularity
      favourites
      isAdult
      coverImage { color }
      trailer { id site thumbnail }
      relations { edges { relationType node { id format title { userPreferred } } } }
      recommendations(sort: RATING_DESC, perPage: 8) {
        nodes { rating mediaRecommendation { id title { userPreferred } } }
      }
      siteUrl
      updatedAt
    }
  }
}
`;

function boundedRetryDelay(response: Response | null, attempt: number, now: number): number {
  const retryAfter = response?.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1_000, 120_000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.min(Math.max(0, date - now), 120_000);
  }
  const reset = Number(response?.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 0) return Math.min(Math.max(0, reset * 1_000 - now), 120_000);
  return Math.min(5_000 * 2 ** attempt, 60_000);
}

async function requestAniListBatch(
  ids: readonly number[],
  options: Required<Pick<AnimeCatalogueBatchOptions, "fetcher" | "now" | "sleep">>,
): Promise<{ media: AniListMedia[]; fetchedAt: string }> {
  const maxAttempts = 5;
  let lastReason: "rate-limited" | "provider-error" | "invalid-response" = "provider-error";
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let response: Response | null = null;
    try {
      response = await options.fetcher("https://graphql.anilist.co", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ query: BATCH_MEDIA_QUERY, variables: { ids, perPage: ids.length } }),
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status === 429) {
        lastReason = "rate-limited";
        if (attempt === maxAttempts - 1) break;
        await options.sleep(boundedRetryDelay(response, attempt, options.now().getTime()));
        continue;
      }
      if (!response.ok) {
        if (response.status === 408 || response.status === 425 || response.status >= 500) {
          lastReason = "provider-error";
          if (attempt === maxAttempts - 1) break;
          await options.sleep(boundedRetryDelay(response, attempt, options.now().getTime()));
          continue;
        }
        throw new Error("invalid-response");
      }
      const payload: unknown = await response.json();
      if (!isObject(payload) || (Array.isArray(payload.errors) && payload.errors.length > 0) ||
          !isObject(payload.data) || !isObject(payload.data.Page) ||
          !isObject(payload.data.Page.pageInfo) ||
          payload.data.Page.pageInfo.hasNextPage !== false ||
          !Array.isArray(payload.data.Page.media) ||
          !payload.data.Page.media.every(isAniListMedia)) {
        throw new Error("invalid-response");
      }
      return { media: payload.data.Page.media, fetchedAt: options.now().toISOString() };
    } catch (error) {
      if (error instanceof Error && error.message === "invalid-response") {
        lastReason = "invalid-response";
        break;
      }
      lastReason = response?.status === 429 ? "rate-limited" : "provider-error";
      if (attempt === maxAttempts - 1) break;
      await options.sleep(boundedRetryDelay(response, attempt, options.now().getTime()));
    }
  }
  throw new Error(lastReason);
}

/**
 * Hydrates an explicit, bounded set of AniList IDs in batches of at most 50.
 * Every returned ID must match the requested set exactly; partial catalogues
 * are never returned. Requests are sequential and rate-limit-aware.
 */
export async function getAnimeDetailsBatch(
  inputIds: readonly number[],
  options: AnimeCatalogueBatchOptions = {},
): Promise<AnimeCatalogueBatchResult> {
  if (!Array.isArray(inputIds) || inputIds.length === 0 || inputIds.length > 500 ||
      inputIds.some(id => !Number.isSafeInteger(id) || id <= 0) ||
      new Set(inputIds).size !== inputIds.length) {
    throw new RangeError("Catalogue hydration requires 1–500 unique positive AniList IDs");
  }
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? (milliseconds => new Promise<void>(resolvePromise => setTimeout(resolvePromise, milliseconds)));
  const requestDelayMs = options.requestDelayMs ?? 2_100;
  if (!Number.isFinite(requestDelayMs) || requestDelayMs < 0 || requestDelayMs > 30_000) {
    throw new RangeError("requestDelayMs must be between 0 and 30000 milliseconds");
  }

  const records: AnimeDetailRecord[] = [];
  const returnedIds = new Set<number>();
  const requestedIds = [...inputIds];
  for (let offset = 0; offset < requestedIds.length; offset += 50) {
    const batchIds = requestedIds.slice(offset, offset + 50);
    let response: { media: AniListMedia[]; fetchedAt: string };
    try {
      response = await requestAniListBatch(batchIds, { fetcher, now, sleep });
    } catch (error) {
      return {
        status: "unavailable",
        reason: error instanceof Error && error.message === "rate-limited"
          ? "rate-limited"
          : error instanceof Error && error.message === "invalid-response"
            ? "invalid-response"
            : "provider-error",
      };
    }
    for (const media of response.media) {
      if (!batchIds.includes(media.id) || returnedIds.has(media.id)) {
        return { status: "unavailable", reason: "invalid-response" };
      }
      returnedIds.add(media.id);
      records.push(mapMedia(media, response.fetchedAt));
    }
    if (offset + 50 < requestedIds.length && requestDelayMs > 0) await sleep(requestDelayMs);
  }

  const missingIds = requestedIds.filter(id => !returnedIds.has(id));
  if (missingIds.length > 0) return { status: "not-found", missingIds };
  const order = new Map(requestedIds.map((id, index) => [id, index]));
  records.sort((left, right) => order.get(left.identity.anilistId)! - order.get(right.identity.anilistId)!);
  return { status: "ok", records, requestedIds, fetchedAt: now().toISOString() };
}

/** Server-only AniList adapter. All provider-specific fields are mapped here, never in UI components. */
export async function getAnimeDetail(id: number): Promise<AnimeCatalogueResult> {
  if (!Number.isSafeInteger(id) || id <= 0) return { status: "not-found" };

  try {
    const response = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ query: MEDIA_QUERY, variables: { id } }),
      next: { revalidate: 3600, tags: [`anilist-media-${id}`] },
      signal: AbortSignal.timeout(8000),
    });

    if (response.status === 404) return { status: "not-found" };
    if (response.status === 429) return { status: "unavailable", reason: "rate-limited" };
    if (!response.ok) return { status: "unavailable", reason: "provider-error" };

    const payload: unknown = await response.json();
    if (!isObject(payload) || !isObject(payload.data)) {
      return { status: "unavailable", reason: "invalid-response" };
    }
    const media = payload.data.Media;
    if (media === null) return { status: "not-found" };
    if (!isAniListMedia(media)) {
      return { status: "unavailable", reason: "invalid-response" };
    }

    const fetchedAt = new Date().toISOString();
    return { status: "ok", record: mapMedia(media, fetchedAt), cache: "provider-cache" };
  } catch {
    return { status: "unavailable", reason: "provider-error" };
  }
}
