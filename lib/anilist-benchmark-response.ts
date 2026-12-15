import type { AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";

export interface AniListPagePayload {
  readonly pageInfo: { readonly currentPage: number; readonly hasNextPage: boolean };
  readonly media: readonly AniListBenchmarkMedia[];
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireField(record: UnknownRecord, key: string, path: string): unknown {
  if (!Object.hasOwn(record, key)) throw new TypeError(`AniList response is missing ${path}.${key}`);
  return record[key];
}

function requireString(value: unknown, path: string): asserts value is string {
  if (typeof value !== "string") throw new TypeError(`AniList response has an invalid ${path}; expected string`);
}

function requireInt(value: unknown, path: string, minimum = 0): asserts value is number {
  if (!Number.isSafeInteger(value) || Number(value) < minimum) {
    throw new TypeError(`AniList response has an invalid ${path}; expected integer`);
  }
}

function requireNullableString(value: unknown, path: string): void {
  if (value !== null && typeof value !== "string") throw new TypeError(`AniList response has an invalid ${path}; expected string or null`);
}

function requireNullableInt(value: unknown, path: string, minimum = 0): void {
  if (value !== null && (!Number.isSafeInteger(value) || Number(value) < minimum)) {
    throw new TypeError(`AniList response has an invalid ${path}; expected integer or null`);
  }
}

function requireNullableBoolean(value: unknown, path: string): void {
  if (value !== null && typeof value !== "boolean") throw new TypeError(`AniList response has an invalid ${path}; expected boolean or null`);
}

function validateTitle(value: unknown, path: string): void {
  if (value === null) return;
  if (!isRecord(value)) throw new TypeError(`AniList response has an invalid ${path}; expected object or null`);
  for (const key of ["userPreferred", "english", "romaji", "native"]) {
    requireNullableString(requireField(value, key, path), `${path}.${key}`);
  }
}

function validateStartDate(value: unknown, path: string): void {
  if (value === null) return;
  if (!isRecord(value)) throw new TypeError(`AniList response has an invalid ${path}; expected object or null`);
  requireNullableInt(requireField(value, "year", path), `${path}.year`, 1);
}

function validateTags(value: unknown, path: string): void {
  if (value === null) return;
  if (!Array.isArray(value)) throw new TypeError(`AniList response has an invalid ${path}; expected array or null`);
  value.forEach((tag, index) => {
    if (tag === null) return;
    const tagPath = `${path}[${index}]`;
    if (!isRecord(tag)) throw new TypeError(`AniList response has an invalid ${tagPath}; expected object or null`);
    requireInt(requireField(tag, "id", tagPath), `${tagPath}.id`, 1);
    requireString(requireField(tag, "name", tagPath), `${tagPath}.name`);
    requireNullableString(requireField(tag, "category", tagPath), `${tagPath}.category`);
    requireNullableInt(requireField(tag, "rank", tagPath), `${tagPath}.rank`);
    requireNullableBoolean(requireField(tag, "isGeneralSpoiler", tagPath), `${tagPath}.isGeneralSpoiler`);
    requireNullableBoolean(requireField(tag, "isMediaSpoiler", tagPath), `${tagPath}.isMediaSpoiler`);
    requireNullableBoolean(requireField(tag, "isAdult", tagPath), `${tagPath}.isAdult`);
  });
}

function validateRelations(value: unknown, path: string): void {
  if (value === null) return;
  if (!isRecord(value)) throw new TypeError(`AniList response has an invalid ${path}; expected object or null`);
  const edges = requireField(value, "edges", path);
  if (edges === null) return;
  if (!Array.isArray(edges)) throw new TypeError(`AniList response has an invalid ${path}.edges; expected array or null`);
  edges.forEach((edge, index) => {
    if (edge === null) return;
    const edgePath = `${path}.edges[${index}]`;
    if (!isRecord(edge)) throw new TypeError(`AniList response has an invalid ${edgePath}; expected object or null`);
    requireNullableString(requireField(edge, "relationType", edgePath), `${edgePath}.relationType`);
    const node = requireField(edge, "node", edgePath);
    if (node === null) return;
    if (!isRecord(node)) throw new TypeError(`AniList response has an invalid ${edgePath}.node; expected object or null`);
    requireInt(requireField(node, "id", `${edgePath}.node`), `${edgePath}.node.id`, 1);
  });
}

function validateMedia(value: unknown, index: number): asserts value is AniListBenchmarkMedia {
  const path = `data.Page.media[${index}]`;
  if (!isRecord(value)) throw new TypeError(`AniList response has an invalid ${path}; expected object`);
  requireInt(requireField(value, "id", path), `${path}.id`, 1);
  requireNullableInt(requireField(value, "idMal", path), `${path}.idMal`, 1);
  validateTitle(requireField(value, "title", path), `${path}.title`);
  for (const key of ["format", "status", "season"]) {
    requireNullableString(requireField(value, key, path), `${path}.${key}`);
  }
  requireNullableInt(requireField(value, "seasonYear", path), `${path}.seasonYear`, 1);
  validateStartDate(requireField(value, "startDate", path), `${path}.startDate`);
  requireNullableInt(requireField(value, "episodes", path), `${path}.episodes`, 0);
  requireNullableInt(requireField(value, "duration", path), `${path}.duration`, 0);
  const genres = requireField(value, "genres", path);
  if (genres !== null && (!Array.isArray(genres) || genres.some(genre => genre !== null && typeof genre !== "string"))) {
    throw new TypeError(`AniList response has an invalid ${path}.genres; expected nullable string array or null`);
  }
  requireNullableInt(requireField(value, "averageScore", path), `${path}.averageScore`, 0);
  requireNullableInt(requireField(value, "popularity", path), `${path}.popularity`, 0);
  requireNullableInt(requireField(value, "favourites", path), `${path}.favourites`, 0);
  requireNullableBoolean(requireField(value, "isAdult", path), `${path}.isAdult`);
  validateTags(requireField(value, "tags", path), `${path}.tags`);
  validateRelations(requireField(value, "relations", path), `${path}.relations`);
  requireNullableString(requireField(value, "siteUrl", path), `${path}.siteUrl`);
  requireNullableInt(requireField(value, "updatedAt", path), `${path}.updatedAt`, 0);
}

/** Validate the complete selected GraphQL response shape before treating provider data as typed catalogue records. */
export function parseAniListPagePayload(value: unknown, requestedPage: number): AniListPagePayload {
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) {
    throw new RangeError("requestedPage must be a positive safe integer");
  }
  if (!isRecord(value)) throw new TypeError("AniList returned an invalid GraphQL response");
  if (Object.hasOwn(value, "errors")) {
    if (!Array.isArray(value.errors)) throw new TypeError("AniList returned a malformed GraphQL errors field");
    if (value.errors.length > 0) throw new Error(`AniList GraphQL error: ${JSON.stringify(value.errors).slice(0, 1_000)}`);
  }
  const data = requireField(value, "data", "response");
  if (!isRecord(data)) throw new TypeError("AniList returned an invalid GraphQL data object");
  const page = requireField(data, "Page", "data");
  if (!isRecord(page)) throw new TypeError("AniList returned an invalid data.Page object");
  const pageInfo = requireField(page, "pageInfo", "data.Page");
  if (!isRecord(pageInfo)) throw new TypeError("AniList Page response is missing pageInfo");
  const currentPage = requireField(pageInfo, "currentPage", "data.Page.pageInfo");
  const hasNextPage = requireField(pageInfo, "hasNextPage", "data.Page.pageInfo");
  if (!Number.isSafeInteger(currentPage) || currentPage !== requestedPage || typeof hasNextPage !== "boolean") {
    throw new TypeError("AniList returned inconsistent pagination metadata");
  }
  const media = requireField(page, "media", "data.Page");
  if (!Array.isArray(media)) throw new TypeError("AniList Page response is missing media array");
  media.forEach(validateMedia);
  return {
    pageInfo: { currentPage: Number(currentPage), hasNextPage },
    media: media as AniListBenchmarkMedia[],
  };
}
