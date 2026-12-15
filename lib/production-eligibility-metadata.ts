import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { AnimeFormat } from "./domain/recommendation.ts";
import type { ProductionCatalogueSnapshot } from "./production-catalogue-snapshot.ts";
import { validateProductionCatalogueSnapshot } from "./production-catalogue-snapshot.ts";
import type { ObservedCatalogueFact } from "./domain/recommendation.ts";
import type {
  EligibilityFactField,
  EligibilityFactProvenance,
  SourceAttributedEligibilityRecord,
} from "./eligibility-metadata.ts";

const FORMATS = new Set<AnimeFormat>([
  "TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC", "MANGA",
]);

interface SelectedFact {
  readonly fact: ObservedCatalogueFact | null;
  readonly conflict: boolean;
}

export interface ProductionEligibilityMetadataBuildResult {
  readonly recordsById: ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord>;
  readonly diagnostics: {
    readonly profileCount: number;
    readonly metadataRecordCount: number;
    readonly mappedFieldCount: number;
    readonly unknownFieldCount: number;
    readonly conflictingFieldCount: number;
    readonly contentTagCount: number;
  };
}

function selectFact(profileFacts: readonly ObservedCatalogueFact[], field: string): SelectedFact {
  const matches = profileFacts.filter(fact => fact.field === field);
  if (matches.length === 0) return { fact: null, conflict: false };
  const values = new Set(matches.map(fact => JSON.stringify(fact.value)));
  if (values.size !== 1) return { fact: null, conflict: true };
  const fact = [...matches].sort((left, right) =>
    Date.parse(right.retrievedAt) - Date.parse(left.retrievedAt) ||
    Date.parse(right.observedAt) - Date.parse(left.observedAt) ||
    left.sourceRef.localeCompare(right.sourceRef),
  )[0]!;
  return { fact, conflict: false };
}

function provenanceFromFact(
  fact: ObservedCatalogueFact,
  sourceField = fact.sourceRef.split(":").slice(2).join(":") || fact.field,
): EligibilityFactProvenance {
  return {
    source: fact.source,
    sourceField,
    sourceRef: fact.sourceRef,
    observedAt: fact.observedAt,
    retrievedAt: fact.retrievedAt,
    freshness: fact.freshness,
  };
}

function validPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function validPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function validYear(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1900 && value <= 9999;
}

function mapContentTags(
  profileFacts: readonly ObservedCatalogueFact[],
): { readonly value: readonly string[] | null; readonly provenance: EligibilityFactProvenance | null; readonly count: number; readonly conflict: boolean } {
  const tagFacts = profileFacts.filter(fact => fact.field === "contentTag");
  if (tagFacts.length === 0) return { value: null, provenance: null, count: 0, conflict: false };
  const aggregate = selectFact(profileFacts, "contentTags");
  if (aggregate.conflict) return { value: null, provenance: null, count: 0, conflict: true };
  if (!aggregate.fact || typeof aggregate.fact.value !== "string" || !aggregate.fact.value.trim()) {
    return { value: null, provenance: null, count: 0, conflict: false };
  }
  if (tagFacts.some(fact => typeof fact.value !== "string" || !fact.value.trim() ||
      fact.source !== aggregate.fact!.source)) {
    return { value: null, provenance: null, count: 0, conflict: true };
  }
  const values = [...new Set(tagFacts.map(fact => String(fact.value).trim()))].sort((a, b) => a.localeCompare(b));
  const freshness = tagFacts.some(fact => fact.freshness === "stale") || aggregate.fact.freshness === "stale"
    ? "stale"
    : tagFacts.every(fact => fact.freshness === "current") && aggregate.fact.freshness === "current"
      ? "current"
      : "unknown";
  const observedAt = tagFacts.reduce((latest, fact) =>
    Date.parse(fact.observedAt) > Date.parse(latest) ? fact.observedAt : latest,
  aggregate.fact.observedAt);
  const retrievedAt = tagFacts.reduce((latest, fact) =>
    Date.parse(fact.retrievedAt) > Date.parse(latest) ? fact.retrievedAt : latest,
  aggregate.fact.retrievedAt);
  return {
    value: values,
    count: values.length,
    conflict: false,
    provenance: {
      source: aggregate.fact.source,
      sourceField: "Media.tags[].name",
      sourceRef: aggregate.fact.sourceRef,
      observedAt,
      retrievedAt,
      freshness,
    },
  };
}

function mapProfile(
  profile: ProductionCatalogueSnapshot["profiles"][number],
  snapshot: ProductionCatalogueSnapshot,
): { readonly record: SourceAttributedEligibilityRecord; readonly mapped: number; readonly unknown: number; readonly conflicts: number; readonly contentTagCount: number } {
  const provenance: Partial<Record<EligibilityFactField, EligibilityFactProvenance>> = {};
  let mapped = 0;
  let unknown = 0;
  let conflicts = 0;

  const formatSelection = selectFact(profile.facts, "format");
  const format = !formatSelection.conflict && formatSelection.fact &&
    typeof formatSelection.fact.value === "string" &&
    FORMATS.has(formatSelection.fact.value as AnimeFormat)
    ? formatSelection.fact.value as AnimeFormat
    : null;
  if (format !== null && formatSelection.fact) {
    provenance.format = provenanceFromFact(formatSelection.fact);
    mapped++;
  } else {
    unknown++;
    if (formatSelection.conflict) conflicts++;
  }

  const episodesSelection = selectFact(profile.facts, "episodes");
  const episodes = !episodesSelection.conflict && episodesSelection.fact &&
    validPositiveInteger(episodesSelection.fact.value)
    ? episodesSelection.fact.value
    : null;
  if (episodes !== null && episodesSelection.fact) {
    provenance.episodes = provenanceFromFact(episodesSelection.fact);
    mapped++;
  } else {
    unknown++;
    if (episodesSelection.conflict) conflicts++;
  }

  const durationSelection = selectFact(profile.facts, "episodeDurationMinutes");
  const episodeDurationMinutes = !durationSelection.conflict && durationSelection.fact &&
    validPositiveNumber(durationSelection.fact.value)
    ? durationSelection.fact.value
    : null;
  if (episodeDurationMinutes !== null && durationSelection.fact) {
    provenance.episodeDurationMinutes = provenanceFromFact(durationSelection.fact, "Media.duration (episode minutes)");
    mapped++;
  } else {
    unknown++;
    if (durationSelection.conflict) conflicts++;
  }

  // AniList Media.duration is episode length, not total film runtime. A separate
  // provider fact must explicitly supply totalRuntimeMinutes before it is used.
  const runtimeSelection = selectFact(profile.facts, "totalRuntimeMinutes");
  const totalRuntimeMinutes = !runtimeSelection.conflict && runtimeSelection.fact &&
    validPositiveNumber(runtimeSelection.fact.value)
    ? runtimeSelection.fact.value
    : null;
  if (totalRuntimeMinutes !== null && runtimeSelection.fact) {
    provenance.totalRuntimeMinutes = provenanceFromFact(runtimeSelection.fact);
    mapped++;
  } else {
    unknown++;
    if (runtimeSelection.conflict) conflicts++;
  }

  const yearSelection = selectFact(profile.facts, "releaseYear");
  const releaseYear = !yearSelection.conflict && yearSelection.fact &&
    validYear(yearSelection.fact.value)
    ? yearSelection.fact.value
    : null;
  if (releaseYear !== null && yearSelection.fact) {
    provenance.releaseYear = provenanceFromFact(yearSelection.fact);
    mapped++;
  } else {
    unknown++;
    if (yearSelection.conflict) conflicts++;
  }

  const tags = mapContentTags(profile.facts);
  if (tags.value && tags.provenance) {
    provenance.contentTags = tags.provenance;
    mapped++;
  } else {
    unknown++;
    if (tags.conflict) conflicts++;
  }

  // The current production AniList ItemProfile has no verified language,
  // dub or streaming-provider evidence. Never derive these from subtitles,
  // titles, format or third-party popularity fields.
  const facts = {
    format,
    episodes,
    episodeDurationMinutes,
    totalRuntimeMinutes,
    releaseYear,
    audioLanguages: null,
    hasDub: null,
    contentTags: tags.value,
    availability: null,
  };

  return {
    record: {
      schemaVersion: 1,
      canonicalId: profile.canonicalId,
      catalogueSnapshotId: snapshot.generationId,
      capturedAt: snapshot.createdAt,
      facts,
      provenance,
    },
    mapped,
    unknown,
    conflicts,
    contentTagCount: tags.count,
  };
}

/**
 * Build eligibility records exclusively from a validated production snapshot.
 * Benchmark snapshots and benchmark entity IDs are not accepted by this API.
 */
export function buildProductionEligibilityMetadata(
  snapshotInput: ProductionCatalogueSnapshot,
): ProductionEligibilityMetadataBuildResult {
  const snapshot = validateProductionCatalogueSnapshot(snapshotInput);
  const recordsById = new Map<CanonicalAnimeId, SourceAttributedEligibilityRecord>();
  let mappedFieldCount = 0;
  let unknownFieldCount = 0;
  let conflictingFieldCount = 0;
  let contentTagCount = 0;

  for (const profile of snapshot.profiles) {
    if (recordsById.has(profile.canonicalId)) {
      throw new TypeError("Production eligibility metadata contains duplicate canonical IDs");
    }
    const result = mapProfile(profile, snapshot);
    recordsById.set(profile.canonicalId, result.record);
    mappedFieldCount += result.mapped;
    unknownFieldCount += result.unknown + 3; // audio languages, dub and availability remain unknown.
    conflictingFieldCount += result.conflicts;
    contentTagCount += result.contentTagCount;
  }

  return {
    recordsById,
    diagnostics: {
      profileCount: snapshot.profiles.length,
      metadataRecordCount: recordsById.size,
      mappedFieldCount,
      unknownFieldCount,
      conflictingFieldCount,
      contentTagCount,
    },
  };
}
