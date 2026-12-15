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

export interface AniListMedia {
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
  relations?: { edges?: Array<{ relationType: string; node: { id: number; format?: string | null; title?: { userPreferred?: string | null } | null } | null } | null> } | null;
  recommendations?: { nodes?: Array<{ rating?: number | null; mediaRecommendation?: { id: number; title?: { userPreferred?: string | null } | null } | null } | null> } | null;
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

export function mapAniListMediaRecord(media: AniListMedia, fetchedAt: string): AnimeDetailRecord {
  const preferred = media.title?.userPreferred ?? media.title?.english ?? media.title?.romaji ?? null;
  const identityObservation = mapAniListIdentityObservation({
    anilistId: media.id,
    malId: media.idMal ?? null,
    observedAt: fetchedAt,
  });
  const relations = (media.relations?.edges ?? []).flatMap((edge) => {
    if (!edge || !edge.node) return [];
    const title = edge.node.title?.userPreferred;
    return title ? [{ id: edge.node.id, relationType: edge.relationType, title, format: edge.node.format ?? null }] : [];
  });
  const recommendations = (media.recommendations?.nodes ?? []).flatMap((node) => {
    if (!node) return [];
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
    if (!isObject(media) || typeof media.id !== "number") {
      return { status: "unavailable", reason: "invalid-response" };
    }

    const fetchedAt = new Date().toISOString();
    return { status: "ok", record: mapAniListMediaRecord(media as unknown as AniListMedia, fetchedAt), cache: "provider-cache" };
  } catch {
    return { status: "unavailable", reason: "provider-error" };
  }
}
