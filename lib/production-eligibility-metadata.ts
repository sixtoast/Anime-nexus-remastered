import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { AnimeFormat } from "./domain/recommendation.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import type { SourceAttributedEligibilityRecord, EligibilityFactField } from "./eligibility-metadata.ts";

const ANIME_FORMATS = new Set<AnimeFormat>([
  "TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC",
]);

function canonicalTime(value: string, label: string): void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError(`${label} must be a canonical ISO timestamp`);
  }
}

function assertPositiveInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError(`${label} must be a positive safe integer`);
  }
}

function assertPositiveNumber(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(`${label} must be a positive finite number`);
  }
}

function sourceProvenance(
  record: AnimeDetailRecord,
  field: "format" | "episodes" | "episodeDurationMinutes" | "seasonYear" | "startDate",
  sourceFieldOverride?: string,
) {
  const fact = record[field];
  const source = fact.provenance.source;
  const sourceField = sourceFieldOverride ?? fact.provenance.sourceField;
  const observedAt = fact.provenance.fetchedAt;
  const retrievedAt = record.fetchedAt;
  if (typeof source !== "string" || !source.trim() ||
      typeof sourceField !== "string" || !sourceField.trim()) {
    throw new TypeError(`AniList ${field} provenance is incomplete`);
  }
  canonicalTime(observedAt, `AniList ${field} observedAt`);
  canonicalTime(retrievedAt, "AniList retrievedAt");
  if (Date.parse(observedAt) > Date.parse(retrievedAt)) {
    throw new TypeError(`AniList ${field} observation post-dates retrieval`);
  }
  return {
    source,
    sourceField,
    sourceRef: `anilist:${record.identity.anilistId}:${sourceField}`,
    observedAt,
    retrievedAt,
    freshness: "current" as const,
  };
}

function parseReleaseYear(record: AnimeDetailRecord): {
  value: number | null;
  field: "seasonYear" | "startDate" | null;
} {
  const seasonYear = record.seasonYear.value;
  if (seasonYear !== null) {
    if (!Number.isInteger(seasonYear) || seasonYear < 1900) {
      throw new TypeError("AniList seasonYear must be a valid year");
    }
    return { value: seasonYear, field: "seasonYear" };
  }
  const startDate = record.startDate.value;
  if (startDate === null) return { value: null, field: null };
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(startDate);
  if (!match) throw new TypeError("AniList startDate is malformed");
  const year = Number(match[1]);
  const month = match[2] === undefined ? null : Number(match[2]);
  const day = match[3] === undefined ? null : Number(match[3]);
  if (year < 1900 || (month !== null && (month < 1 || month > 12)) ||
      (day !== null && (day < 1 || day > 31))) {
    throw new TypeError("AniList startDate is outside supported date bounds");
  }
  return { value: year, field: "startDate" };
}

export interface ProductionEligibilityMetadataBuildResult {
  readonly recordsById: ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord>;
  readonly diagnostics: {
    readonly inputRecordCount: number;
    readonly metadataRecordCount: number;
    readonly excludedAdultOrUnknownCount: number;
    readonly excludedUnresolvedIdentityCount: number;
    readonly knownFormatCount: number;
    readonly knownEpisodeCount: number;
    readonly knownEpisodeDurationCount: number;
    readonly knownReleaseYearCount: number;
    readonly intentionallyUnknownFieldCount: number;
  };
}

/**
 * Maps only explicit AniList eligibility facts. Dub, audio language, content
 * warnings and streaming availability remain unknown because this adapter
 * does not retrieve authoritative evidence for them.
 */
export function buildProductionEligibilityMetadata(input: {
  readonly records: readonly AnimeDetailRecord[];
  readonly canonicalIdByAniListId: ReadonlyMap<number, CanonicalAnimeId>;
  readonly catalogueSnapshotId: string;
  readonly capturedAt: string;
}): ProductionEligibilityMetadataBuildResult {
  if (!input.catalogueSnapshotId.trim()) throw new TypeError("A catalogue generation ID is required");
  canonicalTime(input.capturedAt, "Eligibility metadata capturedAt");
  const seenProviderIds = new Set<number>();
  const records: Array<[CanonicalAnimeId, SourceAttributedEligibilityRecord]> = [];
  const seenCanonicalIds = new Set<CanonicalAnimeId>();
  let excludedAdultOrUnknownCount = 0;
  let excludedUnresolvedIdentityCount = 0;
  let knownFormatCount = 0;
  let knownEpisodeCount = 0;
  let knownEpisodeDurationCount = 0;
  let knownReleaseYearCount = 0;

  for (const record of input.records) {
    const providerId = record.identity.anilistId;
    assertPositiveInteger(providerId, "AniList ID");
    if (seenProviderIds.has(providerId)) {
      throw new TypeError(`Duplicate AniList record in eligibility metadata input: ${providerId}`);
    }
    seenProviderIds.add(providerId);
    canonicalTime(record.fetchedAt, "AniList record fetchedAt");
    if (Date.parse(record.fetchedAt) > Date.parse(input.capturedAt)) {
      throw new TypeError("AniList record retrieval post-dates the eligibility snapshot capture");
    }
    if (record.adult.value !== false) {
      excludedAdultOrUnknownCount++;
      continue;
    }
    const canonicalId = input.canonicalIdByAniListId.get(providerId);
    if (!canonicalId) {
      excludedUnresolvedIdentityCount++;
      continue;
    }
    if (seenCanonicalIds.has(canonicalId)) {
      throw new TypeError(`Multiple AniList records resolve to canonical ID ${canonicalId}`);
    }
    seenCanonicalIds.add(canonicalId);

    let format: AnimeFormat | null = null;
    const provenance: Partial<Record<EligibilityFactField, ReturnType<typeof sourceProvenance>>> = {};
    if (record.format.value !== null) {
      if (!ANIME_FORMATS.has(record.format.value as AnimeFormat)) {
        throw new TypeError(`Unsupported AniList anime format: ${record.format.value}`);
      }
      format = record.format.value as AnimeFormat;
      provenance.format = sourceProvenance(record, "format");
      knownFormatCount++;
    }

    let episodes: number | null = null;
    if (record.episodes.value !== null) {
      assertPositiveInteger(record.episodes.value, "AniList episode count");
      episodes = record.episodes.value;
      provenance.episodes = sourceProvenance(record, "episodes");
      knownEpisodeCount++;
    }

    let episodeDurationMinutes: number | null = null;
    if (record.episodeDurationMinutes.value !== null) {
      assertPositiveNumber(record.episodeDurationMinutes.value, "AniList episode duration");
      episodeDurationMinutes = record.episodeDurationMinutes.value;
      provenance.episodeDurationMinutes = sourceProvenance(record, "episodeDurationMinutes");
      knownEpisodeDurationCount++;
    }

    const releaseYear = parseReleaseYear(record);
    if (releaseYear.value !== null && releaseYear.field !== null) {
      provenance.releaseYear = sourceProvenance(record, releaseYear.field);
      knownReleaseYearCount++;
    }

    records.push([canonicalId, {
      schemaVersion: 1,
      canonicalId,
      catalogueSnapshotId: input.catalogueSnapshotId,
      capturedAt: input.capturedAt,
      facts: {
        format,
        episodes,
        episodeDurationMinutes,
        // Eligibility evaluation derives this from episodes × duration when possible.
        totalRuntimeMinutes: null,
        releaseYear: releaseYear.value,
        audioLanguages: null,
        hasDub: null,
        contentTags: null,
        availability: null,
      },
      provenance,
    }]);
  }

  records.sort(([left], [right]) => left.localeCompare(right));
  return {
    recordsById: new Map(records),
    diagnostics: {
      inputRecordCount: input.records.length,
      metadataRecordCount: records.length,
      excludedAdultOrUnknownCount,
      excludedUnresolvedIdentityCount,
      knownFormatCount,
      knownEpisodeCount,
      knownEpisodeDurationCount,
      knownReleaseYearCount,
      // Four unsupported fields are intentionally unknown per retained record.
      intentionallyUnknownFieldCount: records.length * 4,
    },
  };
}
