import {
  mapAniListMediaRecord,
  type AniListMedia,
  type AnimeDetailRecord,
} from "./anime-catalogue.ts";

export const ANILIST_PRODUCTION_CATALOGUE_ENDPOINT = "https://graphql.anilist.co";
export const ANILIST_PRODUCTION_CATALOGUE_DOCUMENTATION = [
  "https://docs.anilist.co/guide/graphql/pagination",
  "https://docs.anilist.co/guide/rate-limiting",
  "https://docs.anilist.co/guide/graphql/queries/media",
] as const;

export type AniListProductionCatalogueSort =
  | "POPULARITY_DESC"
  | "SCORE_DESC"
  | "ID_DESC";

const MEDIA_FIELDS = `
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
  isAdult
  relations { edges { relationType node { id format title { userPreferred } } } }
  siteUrl
  updatedAt
`;

export const ANILIST_PRODUCTION_CATALOGUE_QUERY = `
query AnimeNexusProductionCataloguePage(
  $page: Int!
  $perPage: Int!
  $sort: [MediaSort!]!
) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { currentPage perPage hasNextPage }
    media(type: ANIME, isAdult: false, sort: $sort) {
      ${MEDIA_FIELDS}
    }
  }
}`;

export interface AniListProductionCatalogueRequest {
  readonly query: string;
  readonly variables: {
    readonly page: number;
    readonly perPage: number;
    readonly sort: readonly AniListProductionCatalogueSort[];
  };
}

export function buildAniListProductionCatalogueRequest(input: {
  readonly page: number;
  readonly perPage: number;
  readonly sort: AniListProductionCatalogueSort;
}): AniListProductionCatalogueRequest {
  if (!Number.isSafeInteger(input.page) || input.page < 1) {
    throw new RangeError("AniList page must be a positive safe integer");
  }
  if (!Number.isSafeInteger(input.perPage) || input.perPage < 1 || input.perPage > 50) {
    throw new RangeError("AniList perPage must be an integer from 1 to 50");
  }
  if (input.page * input.perPage > 5_000) {
    throw new RangeError("AniList Page queries are limited to a maximum depth of 5,000 records");
  }
  if (!["POPULARITY_DESC", "SCORE_DESC", "ID_DESC"].includes(input.sort)) {
    throw new TypeError("Unsupported AniList production catalogue sort");
  }
  return {
    query: ANILIST_PRODUCTION_CATALOGUE_QUERY,
    variables: { page: input.page, perPage: input.perPage, sort: [input.sort] },
  };
}

export interface AniListProductionCataloguePage {
  readonly page: number;
  readonly perPage: number;
  readonly sort: AniListProductionCatalogueSort;
  readonly hasNextPage: boolean;
  readonly records: readonly AnimeDetailRecord[];
  readonly rateLimit: {
    readonly limit: number | null;
    readonly remaining: number | null;
    readonly resetAt: number | null;
  };
}

export type AniListProductionCataloguePageResult =
  | { readonly status: "ok"; readonly page: AniListProductionCataloguePage }
  | { readonly status: "unavailable"; readonly reason: "rate-limited" | "provider-error" | "invalid-response" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

function isNullableNumber(value: unknown): boolean {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function validateDate(value: unknown): boolean {
  if (value === null) return true;
  if (!isObject(value)) return false;
  return ["year", "month", "day"].every(key =>
    hasOwn(value, key) && isNullableNumber(value[key]),
  );
}

function validateTitle(value: unknown): boolean {
  if (value === null) return true;
  if (!isObject(value)) return false;
  return ["userPreferred", "english", "romaji", "native"].every(key =>
    hasOwn(value, key) && isNullableString(value[key]),
  );
}

function validateRelationTitle(value: unknown): boolean {
  if (value === null) return true;
  return isObject(value) &&
    hasOwn(value, "userPreferred") &&
    isNullableString(value.userPreferred);
}

function validateTag(value: unknown): boolean {
  return isObject(value) &&
    Number.isSafeInteger(value.id) && Number(value.id) > 0 &&
    typeof value.name === "string" &&
    typeof value.category === "string" &&
    typeof value.rank === "number" && Number.isFinite(value.rank) &&
    typeof value.isGeneralSpoiler === "boolean" &&
    typeof value.isMediaSpoiler === "boolean" &&
    typeof value.isAdult === "boolean";
}

function validateRelations(value: unknown): boolean {
  if (value === null) return true;
  if (!isObject(value) || !Array.isArray(value.edges)) return false;
  return value.edges.every(edge => {
    if (!isObject(edge) || typeof edge.relationType !== "string" || !isObject(edge.node)) return false;
    if (!Number.isSafeInteger(edge.node.id) || Number(edge.node.id) < 1) return false;
    if (!isNullableString(edge.node.format)) return false;
    return validateRelationTitle(edge.node.title);
  });
}

function validateProductionMedia(value: unknown): value is AniListMedia {
  if (!isObject(value)) return false;
  const required = [
    "id", "idMal", "title", "description", "format", "status", "season",
    "seasonYear", "startDate", "endDate", "episodes", "duration", "genres",
    "tags", "isAdult", "relations", "siteUrl", "updatedAt",
  ];
  if (!required.every(key => hasOwn(value, key))) return false;
  if (!Number.isSafeInteger(value.id) || Number(value.id) < 1) return false;
  if (!isNullableNumber(value.idMal) || !validateTitle(value.title)) return false;
  if (!isNullableString(value.description) || !isNullableString(value.format) ||
      !isNullableString(value.status) || !isNullableString(value.season)) return false;
  if (!isNullableNumber(value.seasonYear) || !validateDate(value.startDate) ||
      !validateDate(value.endDate) || !isNullableNumber(value.episodes) ||
      !isNullableNumber(value.duration)) return false;
  if (value.genres !== null && (!Array.isArray(value.genres) ||
      !value.genres.every(genre => typeof genre === "string"))) return false;
  if (value.tags !== null && (!Array.isArray(value.tags) ||
      !value.tags.every(validateTag))) return false;
  if (value.isAdult !== null && typeof value.isAdult !== "boolean") return false;
  if (!validateRelations(value.relations)) return false;
  if (!isNullableString(value.siteUrl) || !isNullableNumber(value.updatedAt)) return false;
  return true;
}

function graphQLError(payload: Record<string, unknown>): boolean {
  return Array.isArray(payload.errors) && payload.errors.length > 0;
}

export function parseAniListProductionCataloguePage(
  payload: unknown,
  input: {
    readonly page: number;
    readonly perPage: number;
    readonly sort: AniListProductionCatalogueSort;
    readonly fetchedAt: string;
  },
): AniListProductionCataloguePage {
  const request = buildAniListProductionCatalogueRequest(input);
  if (!Number.isFinite(Date.parse(input.fetchedAt)) ||
      new Date(input.fetchedAt).toISOString() !== input.fetchedAt) {
    throw new TypeError("Catalogue page fetchedAt must be a canonical ISO timestamp");
  }
  if (!isObject(payload) || graphQLError(payload) || !isObject(payload.data) ||
      !isObject(payload.data.Page)) {
    throw new TypeError("AniList production catalogue response is missing valid Page data");
  }
  const page = payload.data.Page;
  if (!isObject(page.pageInfo) || page.pageInfo.currentPage !== request.variables.page ||
      page.pageInfo.perPage !== request.variables.perPage ||
      typeof page.pageInfo.hasNextPage !== "boolean" || !Array.isArray(page.media)) {
    throw new TypeError("AniList production catalogue page metadata is invalid");
  }
  if (page.media.length > request.variables.perPage ||
      (page.pageInfo.hasNextPage && page.media.length === 0)) {
    throw new TypeError("AniList production catalogue page has an invalid record count");
  }
  const seen = new Set<number>();
  const records = page.media.map(media => {
    if (!validateProductionMedia(media)) {
      throw new TypeError("AniList production catalogue page contains an invalid media record");
    }
    if (seen.has(media.id)) {
      throw new TypeError("AniList production catalogue page contains duplicate AniList IDs");
    }
    seen.add(media.id);
    return mapAniListMediaRecord(media, input.fetchedAt);
  });
  return {
    page: request.variables.page,
    perPage: request.variables.perPage,
    sort: input.sort,
    hasNextPage: page.pageInfo.hasNextPage,
    records,
    rateLimit: { limit: null, remaining: null, resetAt: null },
  };
}

function headerNumber(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function retryAfterMs(response: Response, now: number): number | null {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter !== null) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.max(0, date - now);
  }
  const resetAt = headerNumber(response.headers, "x-ratelimit-reset");
  return resetAt !== null && resetAt > 0 ? Math.max(0, resetAt * 1_000 - now) : null;
}

export interface AniListProductionCatalogueSourceOptions {
  readonly fetcher?: (input: string, init?: RequestInit) => Promise<Response>;
  readonly minimumRequestIntervalMs?: number;
  readonly maxAttempts?: number;
  readonly now?: () => number;
  readonly sleep?: (milliseconds: number) => Promise<void>;
}

const defaultSleep = (milliseconds: number) =>
  new Promise<void>(resolvePromise => setTimeout(resolvePromise, milliseconds));

export class AniListProductionCatalogueSource {
  private readonly fetcher: (input: string, init?: RequestInit) => Promise<Response>;
  private readonly minimumRequestIntervalMs: number;
  private readonly maxAttempts: number;
  private readonly now: () => number;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private lastRequestAt: number | null = null;
  private blockedUntil: number | null = null;
  private requestQueue: Promise<void> = Promise.resolve();

  constructor(options: AniListProductionCatalogueSourceOptions = {}) {
    this.fetcher = options.fetcher ?? ((input, init) => fetch(input, init));
    this.minimumRequestIntervalMs = options.minimumRequestIntervalMs ?? 2_100;
    this.maxAttempts = options.maxAttempts ?? 5;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
    if (!Number.isSafeInteger(this.minimumRequestIntervalMs) ||
        this.minimumRequestIntervalMs < 0 || this.minimumRequestIntervalMs > 60_000) {
      throw new RangeError("minimumRequestIntervalMs must be between 0 and 60,000");
    }
    if (!Number.isSafeInteger(this.maxAttempts) || this.maxAttempts < 1 || this.maxAttempts > 5) {
      throw new RangeError("maxAttempts must be an integer between 1 and 5");
    }
  }

  private async waitForRequestSlot(): Promise<void> {
    if (this.lastRequestAt === null) return;
    const now = this.now();
    const intervalDelay = this.minimumRequestIntervalMs - (now - this.lastRequestAt);
    const rateLimitDelay = this.blockedUntil === null ? 0 : this.blockedUntil - now;
    const delay = Math.max(intervalDelay, rateLimitDelay);
    if (delay > 0) await this.sleep(delay);
  }

  private readRateLimit(response: Response): AniListProductionCataloguePage["rateLimit"] {
    const limit = headerNumber(response.headers, "x-ratelimit-limit");
    const remaining = headerNumber(response.headers, "x-ratelimit-remaining");
    const resetAt = headerNumber(response.headers, "x-ratelimit-reset");
    if (remaining === 0 && resetAt !== null && resetAt > 0) {
      this.blockedUntil = Math.max(this.blockedUntil ?? 0, resetAt * 1_000);
    }
    return { limit, remaining, resetAt };
  }

  private async acquireRequestQueue(): Promise<() => void> {
    const previous = this.requestQueue;
    let release!: () => void;
    this.requestQueue = new Promise<void>(resolvePromise => { release = resolvePromise; });
    await previous;
    return release;
  }

  async fetchPage(input: {
    readonly page: number;
    readonly perPage?: number;
    readonly sort: AniListProductionCatalogueSort;
  }): Promise<AniListProductionCataloguePageResult> {
    const perPage = input.perPage ?? 50;
    const request = buildAniListProductionCatalogueRequest({
      page: input.page,
      perPage,
      sort: input.sort,
    });
    const release = await this.acquireRequestQueue();
    try {
      for (let attempt = 0; attempt < this.maxAttempts; attempt += 1) {
      await this.waitForRequestSlot();
      this.lastRequestAt = this.now();
      let response: Response;
      try {
        response = await this.fetcher(ANILIST_PRODUCTION_CATALOGUE_ENDPOINT, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
            "user-agent": "Anime-Nexus-Remastered-Production-Catalogue/1.0",
          },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        if (attempt === this.maxAttempts - 1) {
          return { status: "unavailable", reason: "provider-error" };
        }
        await this.sleep(Math.min(1_000 * 2 ** attempt, 60_000));
        continue;
      }

      if (!response.ok) {
        const retryable = response.status === 408 || response.status === 425 ||
          response.status === 429 || response.status >= 500;
        if (!retryable) return { status: "unavailable", reason: "provider-error" };
        if (attempt === this.maxAttempts - 1) {
          return {
            status: "unavailable",
            reason: response.status === 429 ? "rate-limited" : "provider-error",
          };
        }
        const delay = retryAfterMs(response, this.now()) ?? Math.min(1_000 * 2 ** attempt, 60_000);
        if (delay > 15 * 60_000) return { status: "unavailable", reason: "rate-limited" };
        await this.sleep(delay);
        continue;
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return { status: "unavailable", reason: "invalid-response" };
      }
      if (isObject(payload) && graphQLError(payload)) {
        const rateLimited = Array.isArray(payload.errors) && payload.errors.some(error =>
          isObject(error) && (
            error.status === 429 ||
            (typeof error.message === "string" && /too many requests/i.test(error.message))
          ),
        );
        if (rateLimited && attempt < this.maxAttempts - 1) {
          const delay = retryAfterMs(response, this.now()) ?? Math.min(1_000 * 2 ** attempt, 60_000);
          if (delay > 15 * 60_000) return { status: "unavailable", reason: "rate-limited" };
          await this.sleep(delay);
          continue;
        }
        return { status: "unavailable", reason: rateLimited ? "rate-limited" : "invalid-response" };
      }

      try {
        const fetchedAt = new Date(this.now()).toISOString();
        const page = parseAniListProductionCataloguePage(payload, {
          page: request.variables.page,
          perPage: request.variables.perPage,
          sort: input.sort,
          fetchedAt,
        });
        return {
          status: "ok",
          page: {
            ...page,
            rateLimit: this.readRateLimit(response),
          },
        };
      } catch {
        return { status: "unavailable", reason: "invalid-response" };
      }
      }
      return { status: "unavailable", reason: "provider-error" };
    } finally {
      release();
    }
  }
}
