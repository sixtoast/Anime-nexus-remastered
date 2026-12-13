import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { AnimeFormat } from "./domain/recommendation.ts";
import type { CandidateEligibilityFacts } from "./recommendation-eligibility.ts";
import type { SourceAttributedEligibilityRecord } from "./eligibility-metadata.ts";
import {
  validateAniListBenchmarkSnapshot,
  type AniListBenchmarkItem,
  type AniListBenchmarkSnapshot,
} from "./anilist-benchmark-snapshot.ts";

const SUPPORTED_FORMATS = new Set<AnimeFormat>([
  "TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC", "MANGA",
]);

function canonicalTimestamp(value: string): boolean {
  return Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function supportedFormat(value: string | null): AnimeFormat | null {
  return value !== null && SUPPORTED_FORMATS.has(value as AnimeFormat)
    ? value as AnimeFormat
    : null;
}

function positiveInteger(value: number | null): number | null {
  return value !== null && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function provenance(
  item: AniListBenchmarkItem,
  sourceField: string,
  freshness: "current" | "stale",
) {
  return {
    source: "anilist",
    sourceField,
    sourceRef: item.sourceUrl,
    observedAt: item.capturedAt,
    retrievedAt: item.capturedAt,
    freshness,
  } as const;
}

/**
 * Converts only directly supported AniList catalogue facts for benchmark use.
 *
 * Benchmark-local IDs are intentionally retained. They must never be mapped
 * into production profiles or treated as resolved production canonical IDs.
 */
export function createAniListBenchmarkEligibilityMetadata(input: {
  readonly snapshot: AniListBenchmarkSnapshot;
  readonly now: string;
  /** Explicit caller policy; the adapter does not invent a freshness TTL. */
  readonly maximumAgeMs: number;
}): ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord> {
  validateAniListBenchmarkSnapshot(input.snapshot);
  if (!canonicalTimestamp(input.now)) {
    throw new TypeError("Eligibility adapter requires a canonical current timestamp");
  }
  if (!Number.isSafeInteger(input.maximumAgeMs) || input.maximumAgeMs < 1) {
    throw new RangeError("maximumAgeMs must be a positive safe integer");
  }

  const ageMs = Date.parse(input.now) - Date.parse(input.snapshot.capturedAt);
  if (ageMs < 0) throw new TypeError("Current time cannot precede the catalogue snapshot");
  const freshness = ageMs <= input.maximumAgeMs ? "current" : "stale";
  const records = new Map<CanonicalAnimeId, SourceAttributedEligibilityRecord>();

  for (const item of input.snapshot.items) {
    const format = supportedFormat(item.format);
    const episodes = positiveInteger(item.episodes);
    const episodeDurationMinutes = positiveInteger(item.episodeDurationMinutes);
    const facts: CandidateEligibilityFacts = {
      format,
      episodes,
      episodeDurationMinutes,
      totalRuntimeMinutes: null,
      releaseYear: null,
      audioLanguages: null,
      hasDub: null,
      // AniList tags are descriptive, not a guaranteed exhaustive content-safety index.
      contentTags: null,
      availability: null,
    };
    const fieldProvenance: SourceAttributedEligibilityRecord["provenance"] = {
      ...(format !== null ? { format: provenance(item, "Media.format", freshness) } : {}),
      ...(episodes !== null ? { episodes: provenance(item, "Media.episodes", freshness) } : {}),
      ...(episodeDurationMinutes !== null
        ? { episodeDurationMinutes: provenance(item, "Media.duration", freshness) }
        : {}),
    };
    records.set(item.benchmarkEntityId, {
      schemaVersion: 1,
      canonicalId: item.benchmarkEntityId,
      catalogueSnapshotId: input.snapshot.snapshotId,
      capturedAt: input.snapshot.capturedAt,
      facts,
      provenance: fieldProvenance,
    });
  }

  return records;
}
