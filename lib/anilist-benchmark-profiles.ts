import {
  validateAniListBenchmarkSnapshot,
  type AniListBenchmarkItem,
  type AniListBenchmarkSnapshot,
} from "./anilist-benchmark-snapshot.ts";
import {
  createInterpretedFeatureEvidence,
  validateItemProfile,
  type AnimeRelationshipEvidence,
  type AnimeRelationshipType,
  type FeatureDimension,
  type InterpretedFeatureValue,
  type ItemFeatureKey,
  type ItemProfile,
  type ObservedCatalogueFact,
} from "./domain/recommendation.ts";

interface FeatureMapping {
  readonly feature: ItemFeatureKey;
  readonly dimension: FeatureDimension;
  readonly value?: InterpretedFeatureValue;
  readonly confidence: number;
  readonly coverage: number;
}

const GENRE_FEATURES: Readonly<Record<string, readonly FeatureMapping[]>> = {
  action: [{ feature: "action-intensity", dimension: "experience", confidence: 0.62, coverage: 0.35 }],
  comedy: [{ feature: "humour", dimension: "emotional", confidence: 0.62, coverage: 0.35 }],
  romance: [{ feature: "romance", dimension: "emotional", confidence: 0.62, coverage: 0.35 }],
  mystery: [{ feature: "mystery-density", dimension: "narrative", confidence: 0.62, coverage: 0.35 }],
  "sci fi": [{ feature: "world-building", dimension: "narrative", confidence: 0.60, coverage: 0.35 }],
  horror: [{ feature: "darkness", dimension: "emotional", confidence: 0.60, coverage: 0.35 }],
  thriller: [{ feature: "tension", dimension: "emotional", confidence: 0.60, coverage: 0.35 }],
  "slice of life": [{ feature: "warmth", dimension: "emotional", confidence: 0.58, coverage: 0.35 }],
};

const TAG_FEATURES: Readonly<Record<string, readonly FeatureMapping[]>> = {
  "found family": [
    { feature: "found-family", dimension: "relationship", confidence: 0.72, coverage: 0.42 },
    { feature: "party-dynamics", dimension: "relationship", confidence: 0.48, coverage: 0.24 },
  ],
  "ensemble cast": [{ feature: "ensemble-focus", dimension: "relationship", confidence: 0.70, coverage: 0.42 }],
  rivalry: [{ feature: "rivalry", dimension: "relationship", confidence: 0.68, coverage: 0.40 }],
  "coming of age": [
    { feature: "character-focus", dimension: "narrative", confidence: 0.68, coverage: 0.42 },
    { feature: "character-growth", dimension: "narrative", confidence: 0.66, coverage: 0.40 },
  ],
  "character study": [{ feature: "character-focus", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  "character development": [{ feature: "character-growth", dimension: "narrative", confidence: 0.70, coverage: 0.42 }],
  training: [{ feature: "skill-progression", dimension: "narrative", confidence: 0.62, coverage: 0.36 }],
  leveling: [{ feature: "skill-progression", dimension: "narrative", confidence: 0.66, coverage: 0.38 }],
  "adventuring party": [{ feature: "party-dynamics", dimension: "relationship", confidence: 0.78, coverage: 0.48 }],
  teamwork: [{ feature: "party-dynamics", dimension: "relationship", confidence: 0.75, coverage: 0.45 }],
  grimdark: [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.82, coverage: 0.52 }],
  "dark fantasy": [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.68, coverage: 0.40 }],
  dystopian: [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.68, coverage: 0.40 }],
  "body horror": [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.82, coverage: 0.52 }],
  gore: [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.75, coverage: 0.45 }],
  "cosmic horror": [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.78, coverage: 0.48 }],
  "eco-horror": [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.70, coverage: 0.40 }],
  "death game": [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.72, coverage: 0.42 }],
  "psychological horror": [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.74, coverage: 0.44 }],
  war: [{ feature: "grimness-prominence", dimension: "emotional", confidence: 0.58, coverage: 0.34 }],
  psychological: [{ feature: "cognitive-load", dimension: "experience", confidence: 0.66, coverage: 0.40 }],
  survival: [
    { feature: "stakes", dimension: "narrative", confidence: 0.68, coverage: 0.40 },
    { feature: "adventure-structure", dimension: "narrative", confidence: 0.56, coverage: 0.28 },
  ],
  political: [{ feature: "political-complexity", dimension: "narrative", confidence: 0.68, coverage: 0.40 }],
  worldbuilding: [{ feature: "world-building", dimension: "narrative", confidence: 0.68, coverage: 0.40 }],
  "urban fantasy": [{ feature: "fantasy-setting", dimension: "narrative", confidence: 0.80, coverage: 0.50 }],
  magic: [{ feature: "fantasy-setting", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  demons: [{ feature: "fantasy-setting", dimension: "narrative", confidence: 0.62, coverage: 0.32 }],
  dragons: [{ feature: "fantasy-setting", dimension: "narrative", confidence: 0.76, coverage: 0.46 }],
  elf: [{ feature: "fantasy-setting", dimension: "narrative", confidence: 0.74, coverage: 0.44 }],
  witch: [{ feature: "fantasy-setting", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  fairy: [{ feature: "fantasy-setting", dimension: "narrative", confidence: 0.70, coverage: 0.40 }],
  mythology: [{ feature: "fantasy-setting", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  dungeon: [
    { feature: "fantasy-setting", dimension: "narrative", confidence: 0.68, coverage: 0.38 },
    { feature: "adventure-structure", dimension: "narrative", confidence: 0.74, coverage: 0.45 },
  ],
  travel: [{ feature: "adventure-structure", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  quest: [{ feature: "adventure-structure", dimension: "narrative", confidence: 0.78, coverage: 0.48 }],
  journey: [{ feature: "adventure-structure", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  exploration: [{ feature: "adventure-structure", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  "treasure hunting": [{ feature: "adventure-structure", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  expedition: [{ feature: "adventure-structure", dimension: "narrative", confidence: 0.72, coverage: 0.42 }],
  "slapstick": [
    { feature: "humour", dimension: "emotional", confidence: 0.70, coverage: 0.42 },
    { feature: "humour-prominence", dimension: "emotional", confidence: 0.72, coverage: 0.42 },
  ],
  "surreal comedy": [
    { feature: "humour", dimension: "emotional", confidence: 0.72, coverage: 0.42 },
    { feature: "humour-prominence", dimension: "emotional", confidence: 0.76, coverage: 0.45 },
  ],
  satire: [
    { feature: "humour", dimension: "emotional", confidence: 0.68, coverage: 0.40 },
    { feature: "humour-prominence", dimension: "emotional", confidence: 0.70, coverage: 0.42 },
  ],
  cultivation: [{ feature: "skill-progression", dimension: "narrative", confidence: 0.70, coverage: 0.42 }],
  "gag humor": [
    { feature: "humour", dimension: "emotional", confidence: 0.72, coverage: 0.42 },
    { feature: "humour-prominence", dimension: "emotional", confidence: 0.75, coverage: 0.44 },
  ],
  parody: [
    { feature: "humour", dimension: "emotional", confidence: 0.70, coverage: 0.42 },
    { feature: "humour-prominence", dimension: "emotional", confidence: 0.72, coverage: 0.42 },
  ],
  "slow life": [{
    feature: "pacing", dimension: "experience",
    value: { kind: "scaled", value: 0.25, scale: "0-1" },
    confidence: 0.62, coverage: 0.38,
  }],
  "fast paced": [{
    feature: "pacing", dimension: "experience",
    value: { kind: "scaled", value: 0.8, scale: "0-1" },
    confidence: 0.62, coverage: 0.38,
  }],
  "romantic subtext": [{ feature: "chemistry", dimension: "relationship", confidence: 0.64, coverage: 0.38 }],
  "friends to lovers": [{ feature: "relationship-progression", dimension: "relationship", confidence: 0.72, coverage: 0.40 }],
  tragedy: [
    { feature: "melancholy", dimension: "emotional", confidence: 0.68, coverage: 0.40 },
    { feature: "grimness-prominence", dimension: "emotional", confidence: 0.64, coverage: 0.38 },
  ],
  iyashikei: [
    { feature: "warmth", dimension: "emotional", confidence: 0.68, coverage: 0.42 },
    { feature: "grimness-prominence", dimension: "emotional", value: { kind: "scaled", value: 0, scale: "0-1" }, confidence: 0.58, coverage: 0.34 },
  ],
  wholesome: [
    { feature: "warmth", dimension: "emotional", confidence: 0.66, coverage: 0.40 },
    { feature: "grimness-prominence", dimension: "emotional", value: { kind: "scaled", value: 0, scale: "0-1" }, confidence: 0.60, coverage: 0.36 },
  ],
  "feel good": [
    { feature: "warmth", dimension: "emotional", confidence: 0.62, coverage: 0.38 },
    { feature: "grimness-prominence", dimension: "emotional", value: { kind: "scaled", value: 0, scale: "0-1" }, confidence: 0.56, coverage: 0.32 },
  ],
  rehabilitation: [{ feature: "hope", dimension: "emotional", confidence: 0.62, coverage: 0.38 }],
};

const RELATIONSHIP_TYPES: Readonly<Record<string, AnimeRelationshipType>> = {
  PREQUEL: "prequel",
  SEQUEL: "sequel",
  PARENT: "parent",
  SIDE_STORY: "side-story",
  ALTERNATIVE: "alternative-version",
  ADAPTATION: "adaptation",
  SPIN_OFF: "spin-off",
};

export const ANILIST_BENCHMARK_FEATURE_MAP_VERSION = "anilist-benchmark-feature-map-v4";
const FEATURE_MAP_VERSION = ANILIST_BENCHMARK_FEATURE_MAP_VERSION;

function normaliseLabel(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("en-US").replace(/[\s_-]+/g, " ");
}

function addFact(
  facts: ObservedCatalogueFact[],
  item: AniListBenchmarkItem,
  snapshot: AniListBenchmarkSnapshot,
  field: string,
  value: string | number | boolean | null,
): void {
  if (value === null || value === "") return;
  facts.push({
    field,
    value,
    source: "anilist",
    sourceRef: `anilist:${item.providerIdentifier.id}:${field}`,
    observedAt: snapshot.capturedAt,
    retrievedAt: snapshot.capturedAt,
    freshness: "current",
  });
}

function buildFacts(item: AniListBenchmarkItem, snapshot: AniListBenchmarkSnapshot): ObservedCatalogueFact[] {
  const facts: ObservedCatalogueFact[] = [];
  const titles = [item.titles.preferred, item.titles.english, item.titles.romaji, item.titles.native]
    .filter((value): value is string => Boolean(value?.trim()));
  addFact(facts, item, snapshot, "title", [...new Set(titles)].join(" "));
  const genres = [...new Set(item.genres ?? [])];
  addFact(facts, item, snapshot, "genres", genres.join(" "));
  const safeTags = (item.tags ?? []).filter((tag): tag is NonNullable<typeof tag> =>
    tag !== null && tag.isAdult === false && tag.isGeneralSpoiler === false && tag.isMediaSpoiler === false &&
    tag.rank !== null && tag.rank >= 18 && tag.name.trim().length > 0,
  );
  addFact(facts, item, snapshot, "tags", [...new Set(safeTags.map(tag => tag.name))].join(" "));
  addFact(facts, item, snapshot, "format", item.format);
  addFact(facts, item, snapshot, "status", item.status);
  addFact(facts, item, snapshot, "season", item.season);
  addFact(facts, item, snapshot, "releaseYear", item.releaseYear);
  addFact(facts, item, snapshot, "episodes", item.episodes);
  addFact(facts, item, snapshot, "episodeDurationMinutes", item.episodeDurationMinutes);
  return facts;
}

function buildFeatures(item: AniListBenchmarkItem, snapshot: AniListBenchmarkSnapshot) {
  const features = [];
  for (const genre of item.genres ?? []) {
    const mappings = GENRE_FEATURES[normaliseLabel(genre)] ?? [];
    for (const mapping of mappings) {
      features.push(createInterpretedFeatureEvidence({
        feature: mapping.feature,
        dimension: mapping.dimension,
        value: mapping.value ?? { kind: "boolean", value: true },
        confidence: mapping.confidence,
        coverage: mapping.coverage,
        source: "structured-metadata",
        sourceRef: `anilist:${item.providerIdentifier.id}:genre:${normaliseLabel(genre)}:${mapping.feature}`,
        observedAt: snapshot.capturedAt,
        ruleVersion: FEATURE_MAP_VERSION,
      }));
    }
  }
  for (const tag of item.tags ?? []) {
    if (tag === null) continue;
    if (tag.isAdult !== false || tag.isGeneralSpoiler !== false || tag.isMediaSpoiler !== false) continue;
    if (tag.rank === null || !Number.isFinite(tag.rank)) continue;
    const relevance = Math.max(0, Math.min(100, tag.rank)) / 100;
    const mappings = TAG_FEATURES[normaliseLabel(tag.name)] ?? [];
    for (const mapping of mappings) {
      const value: InterpretedFeatureValue = mapping.value?.kind === "scaled"
        ? { ...mapping.value, value: mapping.value.value * relevance }
        : mapping.value?.kind === "boolean"
          ? { kind: "scaled", value: mapping.value.value ? relevance : 0, scale: "0-1" }
          : { kind: "scaled", value: relevance, scale: "0-1" };
      features.push(createInterpretedFeatureEvidence({
        feature: mapping.feature,
        dimension: mapping.dimension,
        value,
        confidence: mapping.confidence,
        coverage: mapping.coverage,
        source: "provider-tag",
        sourceRef: `anilist:${item.providerIdentifier.id}:tag:${tag.id}:${mapping.feature}`,
        observedAt: snapshot.capturedAt,
        ruleVersion: FEATURE_MAP_VERSION,
      }));
    }
  }
  return features;
}

function buildRelationships(
  item: AniListBenchmarkItem,
  snapshot: AniListBenchmarkSnapshot,
  entityByProviderId: ReadonlyMap<string, ItemProfile["canonicalId"]>,
): AnimeRelationshipEvidence[] {
  const relationships: AnimeRelationshipEvidence[] = [];
  const seen = new Set<string>();
  for (const edge of item.relations ?? []) {
    const relation = RELATIONSHIP_TYPES[edge.relationType];
    const target = entityByProviderId.get(edge.relatedProviderIdentifier.id);
    if (!relation || !target || target === item.benchmarkEntityId) continue;
    const key = `${relation}:${target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    relationships.push({
      target,
      relation,
      source: "anilist",
      sourceRef: `anilist:${item.providerIdentifier.id}:relation:${edge.relatedProviderIdentifier.id}:${relation}`,
      confidence: 0.95,
      observedAt: snapshot.capturedAt,
      conflict: false,
    });
  }
  return relationships;
}

/**
 * Creates benchmark-only ItemProfiles from a frozen AniList snapshot.
 * AniList genres/tags are incomplete descriptive metadata, never safety evidence.
 * Only explicitly mapped positive observations are emitted; absence is unknown.
 */
export function buildAniListBenchmarkItemProfiles(
  snapshot: AniListBenchmarkSnapshot,
): readonly ItemProfile[] {
  validateAniListBenchmarkSnapshot(snapshot);
  const entityByProviderId = new Map(
    snapshot.items.map(item => [item.providerIdentifier.id, item.benchmarkEntityId]),
  );
  return snapshot.items.map(item => {
    const profile: ItemProfile = {
      schemaVersion: 1,
      canonicalId: item.benchmarkEntityId,
      facts: buildFacts(item, snapshot),
      features: buildFeatures(item, snapshot),
      relationships: buildRelationships(item, snapshot, entityByProviderId),
      profileUpdatedAt: snapshot.capturedAt,
    };
    validateItemProfile(profile);
    return profile;
  });
}
