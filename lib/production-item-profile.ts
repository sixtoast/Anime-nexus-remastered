import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import {
  createInterpretedFeatureEvidence,
  validateItemProfile,
  type AnimeRelationshipEvidence,
  type AnimeRelationshipType,
  type FeatureDimension,
  type ItemFeatureKey,
  type ItemProfile,
  type ObservedCatalogueFact,
} from "./domain/recommendation.ts";
import {
  createProviderIdentifier,
  type CanonicalAnimeId,
  type ResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";

interface FeatureRule {
  readonly feature: ItemFeatureKey;
  readonly dimension: FeatureDimension;
  readonly confidence: number;
  readonly coverage: number;
}

const GENRE_RULES: Readonly<Record<string, readonly FeatureRule[]>> = {
  action: [{ feature: "action-intensity", dimension: "experience", confidence: 0.62, coverage: 0.35 }],
  comedy: [{ feature: "humour", dimension: "emotional", confidence: 0.62, coverage: 0.35 }],
  romance: [{ feature: "romance", dimension: "emotional", confidence: 0.62, coverage: 0.35 }],
  mystery: [{ feature: "mystery-density", dimension: "narrative", confidence: 0.62, coverage: 0.35 }],
  fantasy: [{ feature: "world-building", dimension: "narrative", confidence: 0.60, coverage: 0.35 }],
  "sci fi": [{ feature: "world-building", dimension: "narrative", confidence: 0.60, coverage: 0.35 }],
  horror: [{ feature: "darkness", dimension: "emotional", confidence: 0.60, coverage: 0.35 }],
  thriller: [{ feature: "tension", dimension: "emotional", confidence: 0.60, coverage: 0.35 }],
  adventure: [{ feature: "wonder", dimension: "emotional", confidence: 0.58, coverage: 0.35 }],
  "slice of life": [{ feature: "warmth", dimension: "emotional", confidence: 0.58, coverage: 0.35 }],
};

const TAG_RULES: Readonly<Record<string, readonly FeatureRule[]>> = {
  "found family": [{ feature: "found-family", dimension: "relationship", confidence: 0.72, coverage: 0.42 }],
  "ensemble cast": [{ feature: "ensemble-focus", dimension: "relationship", confidence: 0.70, coverage: 0.42 }],
  rivalry: [{ feature: "rivalry", dimension: "relationship", confidence: 0.68, coverage: 0.40 }],
  "coming of age": [{ feature: "character-focus", dimension: "narrative", confidence: 0.68, coverage: 0.42 }],
  "character study": [{ feature: "character-focus", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  psychological: [{ feature: "cognitive-load", dimension: "experience", confidence: 0.66, coverage: 0.40 }],
  survival: [{ feature: "stakes", dimension: "narrative", confidence: 0.68, coverage: 0.40 }],
  political: [{ feature: "political-complexity", dimension: "narrative", confidence: 0.68, coverage: 0.40 }],
  worldbuilding: [{ feature: "world-building", dimension: "narrative", confidence: 0.68, coverage: 0.40 }],
  "gag humor": [{ feature: "humour", dimension: "emotional", confidence: 0.68, coverage: 0.40 }],
  parody: [{ feature: "humour", dimension: "emotional", confidence: 0.66, coverage: 0.40 }],
  "romantic subtext": [{ feature: "chemistry", dimension: "relationship", confidence: 0.64, coverage: 0.38 }],
  "friends to lovers": [{ feature: "relationship-progression", dimension: "relationship", confidence: 0.72, coverage: 0.40 }],
  tragedy: [{ feature: "melancholy", dimension: "emotional", confidence: 0.68, coverage: 0.40 }],
  iyashikei: [{ feature: "warmth", dimension: "emotional", confidence: 0.68, coverage: 0.42 }],
};

const RELATION_TYPES: Readonly<Record<string, AnimeRelationshipType>> = {
  PREQUEL: "prequel",
  SEQUEL: "sequel",
  PARENT: "parent",
  SIDE_STORY: "side-story",
  ALTERNATIVE: "alternative-version",
  ADAPTATION: "adaptation",
  SPIN_OFF: "spin-off",
};

function normalise(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("en-US").replace(/[\s_-]+/g, " ");
}

function addFact(
  facts: ObservedCatalogueFact[],
  record: AnimeDetailRecord,
  field: string,
  value: string | number | boolean | null,
  sourceField: string,
): void {
  if (value === null || value === "") return;
  const provenance = record[field as keyof AnimeDetailRecord] as { provenance?: { source: string; sourceField: string; fetchedAt: string } } | undefined;
  facts.push({
    field,
    value,
    source: provenance?.provenance?.source ?? "anilist",
    sourceRef: `anilist:${record.identity.anilistId}:${sourceField}`,
    observedAt: record.fetchedAt,
    retrievedAt: record.fetchedAt,
    freshness: "current",
  });
}

function buildFacts(record: AnimeDetailRecord): ObservedCatalogueFact[] {
  const facts: ObservedCatalogueFact[] = [];
  const titles = [
    record.titles.preferred.value,
    record.titles.english.value,
    record.titles.romaji.value,
    record.titles.native.value,
  ].filter((value): value is string => Boolean(value?.trim()));
  addFact(facts, record, "title", [...new Set(titles)].join(" "), "Media.title");
  addFact(facts, record, "synopsis", record.synopsis.value, "Media.description");
  addFact(facts, record, "format", record.format.value, "Media.format");
  addFact(facts, record, "status", record.status.value, "Media.status");
  addFact(facts, record, "genres", record.genres.value?.filter(Boolean).join(" ") ?? null, "Media.genres");
  const explicitlySafeTags = (record.tags.value ?? []).filter(tag =>
    tag.name.trim().length > 0 && tag.isAdult === false &&
    tag.isGeneralSpoiler === false && tag.isMediaSpoiler === false,
  );
  const rankedFeatureTags = explicitlySafeTags.filter(tag =>
    typeof tag.rank === "number" && Number.isFinite(tag.rank) && tag.rank >= 18,
  );
  addFact(facts, record, "tags", [...new Set(rankedFeatureTags.map(tag => tag.name))].join(" ") || null, "Media.tags");
  addFact(facts, record, "contentTags", [...new Set(explicitlySafeTags.map(tag => tag.name))].join(" ") || null, "Media.tags");
  for (const tag of explicitlySafeTags) {
    facts.push({
      field: "contentTag",
      value: tag.name,
      source: record.tags.provenance.source,
      sourceRef: `anilist:${record.identity.anilistId}:tag:${tag.id}`,
      observedAt: record.tags.provenance.fetchedAt,
      retrievedAt: record.tags.provenance.fetchedAt,
      freshness: "current",
    });
  }
  if (record.seasonYear.value !== null) addFact(facts, record, "releaseYear", record.seasonYear.value, "Media.seasonYear");
  else {
    const year = record.startDate.value ? Number(record.startDate.value.slice(0, 4)) : null;
    addFact(facts, record, "releaseYear", year && Number.isInteger(year) ? year : null, "Media.startDate");
  }
  if (record.episodes.value !== null) addFact(facts, record, "episodes", record.episodes.value, "Media.episodes");
  if (record.episodeDurationMinutes.value !== null) addFact(facts, record, "episodeDurationMinutes", record.episodeDurationMinutes.value, "Media.duration");
  return facts;
}

function buildFeatures(record: AnimeDetailRecord): ItemProfile["features"] {
  const output: ItemProfile["features"][number][] = [];
  const observedAt = record.fetchedAt;
  for (const genre of record.genres.value ?? []) {
    for (const rule of GENRE_RULES[normalise(genre)] ?? []) {
      output.push(createInterpretedFeatureEvidence({
        ...rule,
        value: { kind: "boolean", value: true },
        source: "structured-metadata",
        sourceRef: `anilist:${record.identity.anilistId}:genre:${normalise(genre)}:${rule.feature}`,
        observedAt,
        ruleVersion: "production-anilist-feature-map-v1",
      }));
    }
  }
  for (const tag of record.tags.value ?? []) {
    if (tag.isAdult !== false || tag.isGeneralSpoiler !== false ||
        tag.isMediaSpoiler !== false || typeof tag.rank !== "number" ||
        !Number.isFinite(tag.rank) || tag.rank < 18) continue;
    const relevance = Math.max(0, Math.min(100, tag.rank)) / 100;
    for (const rule of TAG_RULES[normalise(tag.name)] ?? []) {
      output.push(createInterpretedFeatureEvidence({
        ...rule,
        value: { kind: "scaled", value: relevance, scale: "0-1" },
        source: "provider-tag",
        sourceRef: `anilist:${record.identity.anilistId}:tag:${tag.id}:${rule.feature}`,
        observedAt,
        ruleVersion: "production-anilist-feature-map-v1",
      }));
    }
  }
  return output;
}

function buildRelationships(
  record: AnimeDetailRecord,
  canonicalIdByAniListId: ReadonlyMap<number, CanonicalAnimeId>,
): AnimeRelationshipEvidence[] {
  const relationships: AnimeRelationshipEvidence[] = [];
  const seen = new Set<string>();
  for (const edge of record.relations.value ?? []) {
    const relation = RELATION_TYPES[edge.relationType];
    const target = canonicalIdByAniListId.get(edge.id);
    if (!relation || !target || target === record.identity.canonicalId) continue;
    const key = `${relation}:${target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    relationships.push({
      target,
      relation,
      source: "anilist",
      sourceRef: `anilist:${record.identity.anilistId}:relation:${edge.id}:${relation}`,
      confidence: 0.95,
      observedAt: record.fetchedAt,
      conflict: false,
    });
  }
  return relationships;
}

/**
 * Builds a production ItemProfile from a live provider record and a separately
 * verified Nexus identity. Provider IDs and benchmark IDs are never promoted
 * into canonical IDs. Related titles are linked only when their own canonical
 * identity has already been resolved.
 */
export function buildProductionItemProfile(input: {
  readonly record: AnimeDetailRecord;
  readonly identity: ResolvedAnimeIdentity;
  readonly canonicalIdByAniListId?: ReadonlyMap<number, CanonicalAnimeId>;
}): ItemProfile {
  const { record, identity } = input;
  const expectedAniList = createProviderIdentifier("anilist", record.identity.anilistId);
  if (!identity.identifiers.some(identifier =>
    identifier.provider === expectedAniList.provider && identifier.id === expectedAniList.id,
  )) {
    throw new TypeError("Resolved Nexus identity does not contain this AniList record's provider ID");
  }
  if (record.adult.value !== false) {
    throw new TypeError("Production recommendation profiles require an explicitly non-adult provider record");
  }
  const profile: ItemProfile = {
    schemaVersion: 1,
    canonicalId: identity.canonicalId,
    facts: buildFacts(record),
    features: buildFeatures(record),
    relationships: buildRelationships(record, input.canonicalIdByAniListId ?? new Map()),
    profileUpdatedAt: record.fetchedAt,
  };
  return validateItemProfile(profile);
}
