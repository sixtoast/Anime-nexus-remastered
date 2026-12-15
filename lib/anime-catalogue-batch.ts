import {
  mapAniListMediaRecord,
  type AniListMedia,
  type AnimeDetailRecord,
} from "./anime-catalogue.ts";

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
      id idMal
      title { userPreferred english romaji native }
      description(asHtml: false)
      format status season seasonYear
      startDate { year month day }
      endDate { year month day }
      episodes duration genres
      tags { id name category rank isGeneralSpoiler isMediaSpoiler isAdult }
      studios(isMain: true) { nodes { name } }
      averageScore meanScore popularity favourites isAdult
      coverImage { color }
      trailer { id site thumbnail }
      relations { edges { relationType node { id format title { userPreferred } } } }
      recommendations(sort: RATING_DESC, perPage: 8) {
        nodes { rating mediaRecommendation { id title { userPreferred } } }
      }
      siteUrl updatedAt
    }
  }
}`;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function nullableString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}
function nullableNumber(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "number" && Number.isFinite(value));
}
function nullableBoolean(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "boolean";
}
function validDate(value: unknown): boolean {
  return value === undefined || value === null || (isObject(value) &&
    nullableNumber(value.year) && nullableNumber(value.month) && nullableNumber(value.day));
}
function validTitle(value: unknown): boolean {
  return value === undefined || value === null || (isObject(value) &&
    nullableString(value.userPreferred) && nullableString(value.english) &&
    nullableString(value.romaji) && nullableString(value.native));
}
function validTag(value: unknown): boolean {
  return isObject(value) && Number.isSafeInteger(value.id) && Number(value.id) > 0 &&
    typeof value.name === "string" && nullableString(value.category) &&
    nullableNumber(value.rank) && nullableBoolean(value.isGeneralSpoiler) &&
    nullableBoolean(value.isMediaSpoiler) && nullableBoolean(value.isAdult);
}
function validMedia(value: unknown): value is AniListMedia {
  if (!isObject(value) || !Number.isSafeInteger(value.id) || Number(value.id) <= 0) return false;
  if (!("idMal" in value) || !nullableNumber(value.idMal) || !validTitle(value.title) ||
      !nullableString(value.description) || !nullableString(value.format) ||
      !nullableString(value.status) || !nullableString(value.season) ||
      !nullableNumber(value.seasonYear) || !validDate(value.startDate) ||
      !validDate(value.endDate) || !nullableNumber(value.episodes) ||
      !nullableNumber(value.duration) || !nullableString(value.siteUrl) ||
      !nullableNumber(value.updatedAt) || !nullableBoolean(value.isAdult)) return false;
  if (value.genres !== undefined && value.genres !== null &&
      (!Array.isArray(value.genres) || !value.genres.every(item => typeof item === "string"))) return false;
  if (value.tags !== undefined && value.tags !== null &&
      (!Array.isArray(value.tags) || !value.tags.every(validTag))) return false;
  if (value.studios !== undefined && value.studios !== null &&
      (!isObject(value.studios) || (value.studios.nodes !== undefined && value.studios.nodes !== null &&
        (!Array.isArray(value.studios.nodes) || !value.studios.nodes.every(node =>
          node === null || (isObject(node) && typeof node.name === "string")))))) return false;
  for (const key of ["averageScore", "meanScore", "popularity", "favourites"] as const) {
    if (key in value && !nullableNumber(value[key])) return false;
  }
  if (value.coverImage !== undefined && value.coverImage !== null &&
      (!isObject(value.coverImage) || !nullableString(value.coverImage.color))) return false;
  if (value.trailer !== undefined && value.trailer !== null &&
      (!isObject(value.trailer) || typeof value.trailer.id !== "string" ||
        typeof value.trailer.site !== "string" || !nullableString(value.trailer.thumbnail))) return false;
  if (value.relations !== undefined && value.relations !== null &&
      (!isObject(value.relations) || (value.relations.edges !== undefined && value.relations.edges !== null &&
        (!Array.isArray(value.relations.edges) || !value.relations.edges.every(edge =>
          isObject(edge) && typeof edge.relationType === "string" && "node" in edge &&
          (edge.node === null || (isObject(edge.node) && Number.isSafeInteger(edge.node.id) &&
            Number(edge.node.id) > 0 && nullableString(edge.node.format) &&
            (edge.node.title === null || validTitle(edge.node.title)))))))) return false;
  if (value.recommendations !== undefined && value.recommendations !== null &&
      (!isObject(value.recommendations) || (value.recommendations.nodes !== undefined &&
        value.recommendations.nodes !== null && (!Array.isArray(value.recommendations.nodes) ||
          !value.recommendations.nodes.every(node => isObject(node) && nullableNumber(node.rating) &&
            (node.mediaRecommendation === null || (isObject(node.mediaRecommendation) &&
              Number.isSafeInteger(node.mediaRecommendation.id) && Number(node.mediaRecommendation.id) > 0 &&
              (node.mediaRecommendation.title === null || validTitle(node.mediaRecommendation.title)))))))) return false;
  return true;
}

function retryDelay(response: Response | null, attempt: number, now: number): number {
  const header = response?.headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1_000, 120_000);
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.min(Math.max(0, date - now), 120_000);
  }
  const reset = Number(response?.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 0) return Math.min(Math.max(0, reset * 1_000 - now), 120_000);
  return Math.min(5_000 * 2 ** attempt, 60_000);
}

async function requestBatch(
  ids: readonly number[],
  options: Required<Pick<AnimeCatalogueBatchOptions, "fetcher" | "now" | "sleep">>,
): Promise<{ media: AniListMedia[]; fetchedAt: string }> {
  let lastReason: "rate-limited" | "provider-error" | "invalid-response" = "provider-error";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let response: Response | null = null;
    try {
      response = await options.fetcher("https://graphql.anilist.co", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ query: BATCH_MEDIA_QUERY, variables: { ids, perPage: ids.length } }),
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status === 429 || response.status === 408 || response.status === 425 || response.status >= 500) {
        lastReason = response.status === 429 ? "rate-limited" : "provider-error";
        if (attempt === 4) break;
        await options.sleep(retryDelay(response, attempt, options.now().getTime()));
        continue;
      }
      if (!response.ok) throw new Error("invalid-response");
      const payload: unknown = await response.json();
      if (!isObject(payload) || (Array.isArray(payload.errors) && payload.errors.length > 0) ||
          !isObject(payload.data) || !isObject(payload.data.Page) ||
          !isObject(payload.data.Page.pageInfo) ||
          payload.data.Page.pageInfo.hasNextPage !== false ||
          !Array.isArray(payload.data.Page.media) ||
          !payload.data.Page.media.every(validMedia)) throw new Error("invalid-response");
      return { media: payload.data.Page.media, fetchedAt: options.now().toISOString() };
    } catch (error) {
      if (error instanceof Error && error.message === "invalid-response") {
        lastReason = "invalid-response";
        break;
      }
      lastReason = response?.status === 429 ? "rate-limited" : "provider-error";
      if (attempt === 4) break;
      await options.sleep(retryDelay(response, attempt, options.now().getTime()));
    }
  }
  throw new Error(lastReason);
}

/** Hydrates only caller-supplied IDs; it neither discovers IDs nor persists/activates a catalogue. */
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
  const sleep = options.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const requestDelayMs = options.requestDelayMs ?? 2_100;
  if (!Number.isSafeInteger(requestDelayMs) || requestDelayMs < 0 || requestDelayMs > 30_000) {
    throw new RangeError("requestDelayMs must be between 0 and 30000 milliseconds");
  }
  const requestedIds = [...inputIds];
  const records: AnimeDetailRecord[] = [];
  const returnedIds = new Set<number>();
  for (let offset = 0; offset < requestedIds.length; offset += 50) {
    const batchIds = requestedIds.slice(offset, offset + 50);
    let result: { media: AniListMedia[]; fetchedAt: string };
    try {
      result = await requestBatch(batchIds, { fetcher, now, sleep });
    } catch (error) {
      return { status: "unavailable", reason: error instanceof Error &&
        (error.message === "rate-limited" || error.message === "invalid-response")
        ? error.message : "provider-error" };
    }
    for (const media of result.media) {
      if (!batchIds.includes(media.id) || returnedIds.has(media.id)) {
        return { status: "unavailable", reason: "invalid-response" };
      }
      returnedIds.add(media.id);
      records.push(mapAniListMediaRecord(media, result.fetchedAt));
    }
    if (offset + 50 < requestedIds.length && requestDelayMs > 0) await sleep(requestDelayMs);
  }
  const missingIds = requestedIds.filter(id => !returnedIds.has(id));
  if (missingIds.length) return { status: "not-found", missingIds };
  const order = new Map(requestedIds.map((id, index) => [id, index]));
  records.sort((a, b) => order.get(a.identity.anilistId)! - order.get(b.identity.anilistId)!);
  return { status: "ok", records, requestedIds, fetchedAt: now().toISOString() };
}
