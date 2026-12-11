import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  validateItemProfile,
  type AnimeRelationshipType,
  type FeatureEvidenceSource,
  type ItemFeatureKey,
  type ItemProfile,
  type RecommendationFeatureTarget,
} from "./domain/recommendation.ts";

export interface LocalIndexHit {
  readonly canonicalId: CanonicalAnimeId;
  readonly score: number;
  readonly evidenceRefs: readonly string[];
  readonly relationTypes?: readonly AnimeRelationshipType[];
}

export interface LocalAnimeIndexPolicy {
  readonly minimumFeatureConfidence: number;
  readonly minimumFeatureCoverage: number;
  readonly minimumRelationshipConfidence: number;
  readonly eligibleSources: readonly FeatureEvidenceSource[];
}

export interface LocalFeaturePosting {
  readonly itemId: CanonicalAnimeId;
  readonly confidence: number;
  readonly coverage: number;
  readonly observationCount: number;
  readonly sourceRefs: readonly string[];
}

export interface LocalAnimeIndexDiagnostics {
  readonly inputProfileCount: number;
  readonly indexedProfileCount: number;
  readonly indexedFeatureCount: number;
  readonly postingCount: number;
  readonly skippedFeatureObservationCount: number;
}

export const DEFAULT_LOCAL_INDEX_POLICY: LocalAnimeIndexPolicy = {
  minimumFeatureConfidence: 0.55,
  minimumFeatureCoverage: 0.25,
  minimumRelationshipConfidence: 0.7,
  eligibleSources: ["provider-tag", "structured-metadata", "human-annotation"],
};

interface IndexedFeature {
  readonly value: number;
  readonly confidence: number;
  readonly coverage: number;
  readonly observationCount: number;
  readonly sourceRefs: readonly string[];
}

interface LexicalDocument {
  readonly termFrequency: Map<string, number>;
  readonly length: number;
  readonly fields: Map<string, string>;
  readonly termEvidenceRefs: Map<string, Set<string>>;
}

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from",
  "in", "into", "is", "it", "of", "on", "or", "that", "the", "their",
  "this", "to", "was", "with", "you", "your",
]);

export function normaliseSearchTerms(value: string): string[] {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.filter((term) => term.length > 1 && !STOP_WORDS.has(term)) ?? [];
}

function featureValue(value: ItemProfile["features"][number]["value"]): number | null {
  if (value.kind === "scaled") return value.value;
  if (value.kind === "boolean") return value.value ? 1 : 0;
  return null;
}

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

function weightedJaccard(
  left: ReadonlyMap<ItemFeatureKey, IndexedFeature>,
  right: ReadonlyMap<ItemFeatureKey, IndexedFeature>,
): number {
  const keys = new Set([...left.keys(), ...right.keys()]);
  let intersection = 0;
  let union = 0;
  for (const key of keys) {
    const a = left.get(key);
    const b = right.get(key);
    const av = a ? a.value * a.confidence * a.coverage : 0;
    const bv = b ? b.value * b.confidence * b.coverage : 0;
    intersection += Math.min(av, bv);
    union += Math.max(av, bv);
  }
  return union > 0 ? intersection / union : 0;
}

/**
 * Provider-neutral, deterministic local index. It is an in-memory query engine;
 * a persistent repository must supply profiles when the server process starts.
 */
export class LocalAnimeIndex {
  readonly schemaVersion = 1 as const;
  readonly diagnostics: LocalAnimeIndexDiagnostics;
  private readonly featurePostings = new Map<ItemFeatureKey, readonly LocalFeaturePosting[]>();
  private readonly profiles = new Map<CanonicalAnimeId, ItemProfile>();
  private readonly features = new Map<CanonicalAnimeId, Map<ItemFeatureKey, IndexedFeature>>();
  private readonly lexical = new Map<CanonicalAnimeId, LexicalDocument>();
  private readonly documentFrequency = new Map<string, number>();
  private readonly averageDocumentLength: number;
  private readonly policy: LocalAnimeIndexPolicy;

  constructor(
    itemProfiles: readonly ItemProfile[],
    policy: LocalAnimeIndexPolicy = DEFAULT_LOCAL_INDEX_POLICY,
  ) {
    assertUnit(policy.minimumFeatureConfidence, "minimumFeatureConfidence");
    assertUnit(policy.minimumFeatureCoverage, "minimumFeatureCoverage");
    assertUnit(policy.minimumRelationshipConfidence, "minimumRelationshipConfidence");
    this.policy = policy;

    let totalLength = 0;
    let skippedFeatureObservationCount = 0;
    const postings = new Map<ItemFeatureKey, LocalFeaturePosting[]>();
    for (const profile of itemProfiles) {
      validateItemProfile(profile);
      if (this.profiles.has(profile.canonicalId)) {
        throw new TypeError(`Duplicate canonical anime profile: ${profile.canonicalId}`);
      }
      this.profiles.set(profile.canonicalId, profile);
      const indexed = this.indexFeatures(profile);
      this.features.set(profile.canonicalId, indexed.features);
      skippedFeatureObservationCount += indexed.skipped;
      for (const [feature, observation] of indexed.features) {
        const list = postings.get(feature) ?? [];
        list.push({
          itemId: profile.canonicalId,
          confidence: observation.confidence,
          coverage: observation.coverage,
          observationCount: observation.observationCount,
          sourceRefs: observation.sourceRefs,
        });
        postings.set(feature, list);
      }
      const document = this.indexLexical(profile);
      this.lexical.set(profile.canonicalId, document);
      totalLength += document.length;
      for (const term of document.termFrequency.keys()) {
        this.documentFrequency.set(term, (this.documentFrequency.get(term) ?? 0) + 1);
      }
    }
    let postingCount = 0;
    for (const [feature, list] of [...postings.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      list.sort((a, b) => a.itemId.localeCompare(b.itemId));
      this.featurePostings.set(feature, list);
      postingCount += list.length;
    }
    this.averageDocumentLength = this.profiles.size > 0
      ? totalLength / this.profiles.size
      : 0;
    this.diagnostics = {
      inputProfileCount: itemProfiles.length,
      indexedProfileCount: this.profiles.size,
      indexedFeatureCount: this.featurePostings.size,
      postingCount,
      skippedFeatureObservationCount,
    };
  }

  get size(): number {
    return this.profiles.size;
  }

  getProfile(id: CanonicalAnimeId): ItemProfile | undefined {
    return this.profiles.get(id);
  }

  getFeaturePostings(feature: ItemFeatureKey): readonly LocalFeaturePosting[] {
    return this.featurePostings.get(feature) ?? [];
  }

  searchByFeatureTargets(
    targets: readonly RecommendationFeatureTarget[],
    limit: number,
  ): LocalIndexHit[] {
    this.assertLimit(limit);
    const preferred = targets.filter((target) => target.direction === "prefer");
    const hits: LocalIndexHit[] = [];
    for (const [canonicalId, features] of this.features) {
      let best = 0;
      const refs: string[] = [];
      for (const target of preferred) {
        const feature = features.get(target.feature);
        if (!feature) continue;
        const importance = target.importance === "strong" ? 1 : 0.7;
        const score = feature.value * feature.confidence * feature.coverage * importance;
        if (score > 0) {
          best = Math.max(best, score);
          refs.push(...feature.sourceRefs);
        }
      }
      if (best > 0) hits.push({ canonicalId, score: best, evidenceRefs: [...new Set(refs)] });
    }
    return hits.sort((a, b) => b.score - a.score || a.canonicalId.localeCompare(b.canonicalId)).slice(0, limit);
  }

  searchSimilar(
    anchorIds: readonly CanonicalAnimeId[],
    limit: number,
  ): LocalIndexHit[] {
    this.assertLimit(limit);
    const anchors = [...new Set(anchorIds)]
      .map((id) => this.features.get(id))
      .filter((features): features is Map<ItemFeatureKey, IndexedFeature> => Boolean(features));
    if (!anchors.length) return [];

    const hits: LocalIndexHit[] = [];
    for (const [canonicalId, features] of this.features) {
      if (anchorIds.includes(canonicalId)) continue;
      const scores = anchors.map((anchor) => weightedJaccard(anchor, features));
      const score = Math.max(...scores);
      if (score > 0) {
        hits.push({
          canonicalId,
          score,
          evidenceRefs: [...new Set([...features.values()].flatMap((feature) => feature.sourceRefs))],
        });
      }
    }
    return hits.sort((a, b) => b.score - a.score || a.canonicalId.localeCompare(b.canonicalId)).slice(0, limit);
  }

  searchLexical(queryTerms: readonly string[], limit: number): LocalIndexHit[] {
    this.assertLimit(limit);
    const terms = [...new Set(queryTerms.flatMap(normaliseSearchTerms))];
    if (!terms.length || this.averageDocumentLength <= 0) return [];

    const k1 = 1.2;
    const b = 0.75;
    const hits: LocalIndexHit[] = [];
    for (const [canonicalId, document] of this.lexical) {
      let score = 0;
      const refs: string[] = [];
      for (const term of terms) {
        const tf = document.termFrequency.get(term) ?? 0;
        if (!tf) continue;
        const df = this.documentFrequency.get(term) ?? 0;
        const idf = Math.log(1 + (this.profiles.size - df + 0.5) / (df + 0.5));
        const denominator = tf + k1 * (1 - b + b * document.length / this.averageDocumentLength);
        score += idf * (tf * (k1 + 1)) / denominator;
        for (const ref of document.termEvidenceRefs.get(term) ?? []) refs.push(ref);
      }
      if (score > 0) hits.push({ canonicalId, score, evidenceRefs: [...new Set(refs)] });
    }
    return hits.sort((a, b) => b.score - a.score || a.canonicalId.localeCompare(b.canonicalId)).slice(0, limit);
  }

  searchRelated(
    anchorIds: readonly CanonicalAnimeId[],
    relations?: readonly AnimeRelationshipType[],
    limit = 20,
  ): LocalIndexHit[] {
    this.assertLimit(limit);
    const allowed = relations ? new Set(relations) : null;
    const hits = new Map<CanonicalAnimeId, {
      score: number;
      refs: Set<string>;
      relations: Set<AnimeRelationshipType>;
    }>();

    const add = (target: CanonicalAnimeId, relation: AnimeRelationshipType, confidence: number, sourceRef: string) => {
      if (allowed && !allowed.has(relation)) return;
      if (!this.profiles.has(target)) return;
      if (confidence < this.policy.minimumRelationshipConfidence) return;
      const current = hits.get(target) ?? { score: 0, refs: new Set<string>(), relations: new Set<AnimeRelationshipType>() };
      current.score = Math.max(current.score, confidence);
      current.refs.add(sourceRef);
      current.relations.add(relation);
      hits.set(target, current);
    };

    for (const anchorId of new Set(anchorIds)) {
      const anchor = this.profiles.get(anchorId);
      for (const relationship of anchor?.relationships ?? []) {
        if (!relationship.conflict) {
          add(relationship.target, relationship.relation, relationship.confidence, relationship.sourceRef);
        }
      }
      for (const [candidateId, profile] of this.profiles) {
        if (candidateId === anchorId) continue;
        for (const relationship of profile.relationships) {
          if (relationship.target === anchorId && !relationship.conflict) {
            add(candidateId, relationship.relation, relationship.confidence, relationship.sourceRef);
          }
        }
      }
    }

    return [...hits.entries()]
      .filter(([id]) => !anchorIds.includes(id))
      .map(([canonicalId, value]) => ({
        canonicalId,
        score: value.score,
        evidenceRefs: [...value.refs],
        relationTypes: [...value.relations],
      }))
      .sort((a, b) => b.score - a.score || a.canonicalId.localeCompare(b.canonicalId))
      .slice(0, limit);
  }

  private indexFeatures(profile: ItemProfile): {
    features: Map<ItemFeatureKey, IndexedFeature>;
    skipped: number;
  } {
    const grouped = new Map<ItemFeatureKey, Array<{
      value: number;
      confidence: number;
      coverage: number;
      sourceRef: string;
    }>>();
    let skipped = 0;
    for (const feature of profile.features) {
      const value = featureValue(feature.value);
      if (
        value === null ||
        !this.policy.eligibleSources.includes(feature.source) ||
        feature.confidence < this.policy.minimumFeatureConfidence ||
        feature.coverage < this.policy.minimumFeatureCoverage
      ) {
        skipped += 1;
        continue;
      }
      const observations = grouped.get(feature.feature) ?? [];
      observations.push({
        value,
        confidence: feature.confidence,
        coverage: feature.coverage,
        sourceRef: feature.sourceRef,
      });
      grouped.set(feature.feature, observations);
    }

    const features = new Map<ItemFeatureKey, IndexedFeature>();
    for (const [feature, observations] of grouped) {
      const totalWeight = observations.reduce(
        (sum, item) => sum + item.confidence * item.coverage,
        0,
      );
      if (totalWeight <= 0) continue;
      const value = observations.reduce(
        (sum, item) => sum + item.value * item.confidence * item.coverage,
        0,
      ) / totalWeight;
      const confidence = observations.reduce(
        (sum, item) => sum + item.confidence * item.confidence * item.coverage,
        0,
      ) / totalWeight;
      features.set(feature, {
        value,
        confidence,
        coverage: Math.max(...observations.map((item) => item.coverage)),
        observationCount: observations.length,
        sourceRefs: [...new Set(observations.map((item) => item.sourceRef))].sort(),
      });
    }
    return { features, skipped };
  }

  private indexLexical(profile: ItemProfile): LexicalDocument {
    const fields = new Map<string, string>();
    for (const fact of profile.facts) {
      if ((fact.field === "title" || fact.field === "synopsis") && typeof fact.value === "string") {
        fields.set(fact.field, fact.value);
      }
    }
    const terms = new Map<string, number>();
    const termEvidenceRefs = new Map<string, Set<string>>();
    const addTerms = (field: string, weight: number) => {
      const source = profile.facts.find((fact) => fact.field === field && typeof fact.value === "string");
      const values = normaliseSearchTerms(fields.get(field) ?? "");
      for (const term of values) {
        terms.set(term, (terms.get(term) ?? 0) + weight);
        if (source) {
          const refs = termEvidenceRefs.get(term) ?? new Set<string>();
          refs.add(source.sourceRef);
          termEvidenceRefs.set(term, refs);
        }
      }
      return values.length;
    };
    const titleLength = addTerms("title", 3);
    const synopsisLength = addTerms("synopsis", 1);
    const length = titleLength * 3 + synopsisLength;
    return { termFrequency: terms, length, fields, termEvidenceRefs };
  }

  private assertLimit(limit: number): void {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new RangeError("Local index limit must be an integer from 1 to 500");
    }
  }
}
