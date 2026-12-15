import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  summariseFeatureEvidence,
  type FeatureObservationSummary,
} from "./feature-evidence-summary.ts";
import {
  validateItemProfile,
  validateUserPreferenceProfile,
  type AnimeRelationshipType,
  type FeatureEvidenceSource,
  type ItemFeatureKey,
  type ItemProfile,
  type RecommendationFeatureTarget,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import type {
  AggregatedPreferenceProfile,
  PreferenceWindowAggregate,
} from "./recommendation-preferences.ts";

export interface LocalIndexHit {
  readonly canonicalId: CanonicalAnimeId;
  readonly score: number;
  readonly evidenceRefs: readonly string[];
  readonly relationTypes?: readonly AnimeRelationshipType[];
}

export interface LocalSimilarSearchResult {
  readonly hits: readonly LocalIndexHit[];
  readonly diagnostics: {
    readonly anchorCount: number;
    /** Posting entries visited across all anchor features, including overlaps. */
    readonly featurePostingVisitCount: number;
    readonly candidateProfileCount: number;
    readonly indexProfileCount: number;
  };
}

export interface LocalLexicalSearchResult {
  readonly hits: readonly LocalIndexHit[];
  readonly diagnostics: {
    readonly queryTermCount: number;
    /** Term-posting entries visited across query terms, including overlaps. */
    readonly lexicalPostingVisitCount: number;
    readonly candidateDocumentCount: number;
    readonly indexDocumentCount: number;
  };
}

export interface LocalRelationshipSearchResult {
  readonly hits: readonly LocalIndexHit[];
  readonly diagnostics: {
    readonly anchorCount: number;
    /** Relationship edges visited from forward and reverse adjacency lists. */
    readonly relationshipEdgeVisitCount: number;
    readonly candidateProfileCount: number;
    readonly indexProfileCount: number;
  };
}

export interface LocalPreferenceRetrievalChannel {
  readonly id: string;
  readonly kind: "taste-cluster" | "stable" | "recent" | "session" | "explicit-target";
  readonly feature: ItemFeatureKey;
  readonly preferenceConfidence: number;
}

export interface LocalPreferenceFeatureHit {
  readonly canonicalId: CanonicalAnimeId;
  readonly matchedFeatures: readonly ItemFeatureKey[];
  readonly evidenceRefs: readonly string[];
  readonly channels: readonly LocalPreferenceRetrievalChannel[];
  readonly matchedFeatureCount: number;
  readonly matchedChannelCount: number;
}

export interface LocalPreferenceFeatureSearchResult {
  readonly hits: readonly LocalPreferenceFeatureHit[];
  readonly diagnostics: {
    readonly queryFeatureCount: number;
    readonly queriedChannelCount: number;
    readonly candidateCount: number;
    /** Total feature-posting entries visited across all preference channels. */
    readonly featurePostingVisitCount: number;
    readonly truncated: boolean;
    readonly indexProfileCount: number;
    readonly indexPostingCount: number;
  };
}

export interface LocalAnimeIndexPolicy {
  readonly minimumFeatureConfidence: number;
  readonly minimumFeatureCoverage: number;
  readonly minimumRelationshipConfidence: number;
  readonly eligibleFeatureSources?: readonly FeatureEvidenceSource[];
}

export const DEFAULT_LOCAL_INDEX_POLICY: LocalAnimeIndexPolicy = {
  minimumFeatureConfidence: 0.6,
  minimumFeatureCoverage: 0.3,
  minimumRelationshipConfidence: 0.7,
  eligibleFeatureSources: ["provider-tag", "structured-metadata", "human-annotation"],
};

type IndexedFeature = FeatureObservationSummary;

export interface IndexedFeaturePosting {
  readonly canonicalId: CanonicalAnimeId;
  readonly value: number;
  readonly confidence: number;
  readonly coverage: number;
  readonly disagreement: number;
  readonly observationCount: number;
  readonly sourceRefs: readonly string[];
}

export interface LocalAnimeIndexDiagnostics {
  readonly profileCount: number;
  readonly indexedFeatureCount: number;
  readonly postingCount: number;
  readonly acceptedFeatureObservationCount: number;
  readonly multiSourceFeatureCount: number;
  readonly deduplicatedObservationCount: number;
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
  let intersection = 0;
  let union = 0;
  // Shared and left-only features are handled in one pass over the left map.
  for (const [key, a] of left) {
    const b = right.get(key);
    const av = a.value * a.confidence * a.coverage;
    const bv = b ? b.value * b.confidence * b.coverage : 0;
    intersection += Math.min(av, bv);
    union += Math.max(av, bv);
  }
  // Only right-only features remain; avoid allocating a temporary union Set
  // for every anchor/candidate comparison.
  for (const [key, b] of right) {
    if (left.has(key)) continue;
    union += b.value * b.confidence * b.coverage;
  }
  return union > 0 ? intersection / union : 0;
}



function validatePreferenceAggregateWindow(
  window: PreferenceWindowAggregate,
  expectedName: "stable" | "recent" | "session",
): void {
  if (window.window !== expectedName || !Number.isFinite(Date.parse(window.asOf))) {
    throw new TypeError(`Invalid ${expectedName} preference aggregate window`);
  }
  if (!Number.isInteger(window.includedEvidenceCount) || window.includedEvidenceCount < 0 ||
      !Number.isInteger(window.ignoredNonDirectionalCount) || window.ignoredNonDirectionalCount < 0) {
    throw new RangeError("Aggregate window counts must be non-negative integers");
  }
  const seen = new Set<ItemFeatureKey>();
  for (const feature of window.features) {
    if (seen.has(feature.feature)) throw new TypeError("Aggregate feature keys must be unique per window");
    seen.add(feature.feature);
    if (feature.balance !== null && (!Number.isFinite(feature.balance) || feature.balance < -1 || feature.balance > 1)) {
      throw new RangeError("Aggregate preference balance must be between -1 and 1");
    }
    if (feature.meanEvidenceConfidence !== null) assertUnit(feature.meanEvidenceConfidence, "Aggregate evidence confidence");
    if (!Number.isInteger(feature.evidenceCount) || feature.evidenceCount < 0 ||
        !Number.isInteger(feature.distinctItemCount) || feature.distinctItemCount < 0 ||
        !Number.isFinite(feature.positiveSupport) || feature.positiveSupport < 0 ||
        !Number.isFinite(feature.negativeSupport) || feature.negativeSupport < 0) {
      throw new RangeError("Aggregate evidence counts and support values must be non-negative");
    }
    if (feature.lastObservedAt !== null && !Number.isFinite(Date.parse(feature.lastObservedAt))) {
      throw new TypeError("Aggregate lastObservedAt must be a valid timestamp");
    }
  }
}

function buildPreferenceChannels(input: {
  preferences: UserPreferenceProfile;
  aggregates: AggregatedPreferenceProfile;
  explicitTargets?: readonly RecommendationFeatureTarget[];
}): LocalPreferenceRetrievalChannel[] {
  const channels: LocalPreferenceRetrievalChannel[] = [];
  for (const cluster of input.preferences.clusters) {
    for (const feature of cluster.features) {
      if (feature.direction !== "prefer" || feature.confidence <= 0) continue;
      channels.push({
        id: `cluster:${cluster.id}:${feature.feature}`,
        kind: "taste-cluster",
        feature: feature.feature,
        preferenceConfidence: feature.confidence,
      });
    }
  }
  const addWindow = (window: PreferenceWindowAggregate, kind: "stable" | "recent" | "session") => {
    for (const feature of window.features) {
      if (feature.balance === null || feature.balance <= 0 || feature.meanEvidenceConfidence === null) continue;
      channels.push({
        id: `${kind}:${feature.feature}`,
        kind,
        feature: feature.feature,
        preferenceConfidence: feature.balance * feature.meanEvidenceConfidence,
      });
    }
  };
  addWindow(input.aggregates.stable, "stable");
  addWindow(input.aggregates.recent, "recent");
  addWindow(input.aggregates.session, "session");
  for (const target of input.explicitTargets ?? []) {
    if (target.direction !== "prefer") continue;
    channels.push({
      id: `explicit:${target.feature}`,
      kind: "explicit-target",
      feature: target.feature,
      preferenceConfidence: target.importance === "strong" ? 1 : 0.75,
    });
  }
  const unique = new Map<string, LocalPreferenceRetrievalChannel>();
  for (const channel of channels) {
    const current = unique.get(channel.id);
    if (!current || channel.preferenceConfidence > current.preferenceConfidence) {
      unique.set(channel.id, channel);
    }
  }
  return [...unique.values()].sort((a, b) =>
    a.feature.localeCompare(b.feature) || a.id.localeCompare(b.id),
  );
}

/**
 * Provider-neutral, deterministic local index. It is an in-memory query engine;
 * a persistent repository must supply profiles when the server process starts.
 */
export class LocalAnimeIndex {
  private readonly profiles = new Map<CanonicalAnimeId, ItemProfile>();
  private readonly features = new Map<CanonicalAnimeId, Map<ItemFeatureKey, IndexedFeature>>();
  /** Inverted postings keep feature lookup proportional to matching candidates. */
  private readonly featurePostings = new Map<ItemFeatureKey, Set<CanonicalAnimeId>>();
  private readonly lexical = new Map<CanonicalAnimeId, LexicalDocument>();
  private readonly lexicalPostings = new Map<string, Set<CanonicalAnimeId>>();
  private readonly incomingRelationships = new Map<CanonicalAnimeId, Array<{
    readonly sourceId: CanonicalAnimeId;
    readonly relationship: ItemProfile["relationships"][number];
  }>>();
  private readonly documentFrequency = new Map<string, number>();
  private readonly averageDocumentLength: number;
  private readonly policy: LocalAnimeIndexPolicy;
  /** Maintained during construction so diagnostics are constant-time. */
  private featurePostingCount = 0;
  private acceptedFeatureObservationCount = 0;
  private multiSourceFeatureCount = 0;
  private deduplicatedObservationCount = 0;

  constructor(
    itemProfiles: readonly ItemProfile[],
    policy: LocalAnimeIndexPolicy = DEFAULT_LOCAL_INDEX_POLICY,
  ) {
    assertUnit(policy.minimumFeatureConfidence, "minimumFeatureConfidence");
    assertUnit(policy.minimumFeatureCoverage, "minimumFeatureCoverage");
    assertUnit(policy.minimumRelationshipConfidence, "minimumRelationshipConfidence");
    this.policy = policy;

    let totalLength = 0;
    for (const profile of itemProfiles) {
      validateItemProfile(profile);
      if (this.profiles.has(profile.canonicalId)) {
        throw new TypeError(`Duplicate canonical anime profile: ${profile.canonicalId}`);
      }
      this.profiles.set(profile.canonicalId, profile);
      for (const relationship of profile.relationships) {
        const incoming = this.incomingRelationships.get(relationship.target) ?? [];
        incoming.push({ sourceId: profile.canonicalId, relationship });
        this.incomingRelationships.set(relationship.target, incoming);
      }
      const indexedFeatures = this.indexFeatures(profile);
      this.features.set(profile.canonicalId, indexedFeatures.features);
      this.acceptedFeatureObservationCount += indexedFeatures.acceptedObservationCount;
      this.multiSourceFeatureCount += indexedFeatures.multiSourceFeatureCount;
      this.deduplicatedObservationCount += indexedFeatures.deduplicatedObservationCount;
      for (const feature of indexedFeatures.features.keys()) {
        const posting = this.featurePostings.get(feature) ?? new Set<CanonicalAnimeId>();
        if (!posting.has(profile.canonicalId)) {
          posting.add(profile.canonicalId);
          this.featurePostingCount += 1;
        }
        this.featurePostings.set(feature, posting);
      }
      const document = this.indexLexical(profile);
      this.lexical.set(profile.canonicalId, document);
      totalLength += document.length;
      for (const term of document.termFrequency.keys()) {
        this.documentFrequency.set(term, (this.documentFrequency.get(term) ?? 0) + 1);
        const posting = this.lexicalPostings.get(term) ?? new Set<CanonicalAnimeId>();
        posting.add(profile.canonicalId);
        this.lexicalPostings.set(term, posting);
      }
    }
    this.averageDocumentLength = this.profiles.size > 0
      ? totalLength / this.profiles.size
      : 0;
  }

  get size(): number {
    return this.profiles.size;
  }

  get diagnostics(): LocalAnimeIndexDiagnostics {
    return {
      profileCount: this.profiles.size,
      indexedFeatureCount: this.featurePostings.size,
      postingCount: this.featurePostingCount,
      acceptedFeatureObservationCount: this.acceptedFeatureObservationCount,
      multiSourceFeatureCount: this.multiSourceFeatureCount,
      deduplicatedObservationCount: this.deduplicatedObservationCount,
    };
  }

  getFeaturePostings(feature: ItemFeatureKey): readonly IndexedFeaturePosting[] {
    return [...(this.featurePostings.get(feature) ?? [])]
      .sort((a, b) => a.localeCompare(b))
      .flatMap((canonicalId) => {
        const indexed = this.features.get(canonicalId)?.get(feature);
        if (!indexed) return [];
        return [{
          canonicalId,
          value: indexed.value,
          confidence: indexed.confidence,
          coverage: indexed.coverage,
          disagreement: indexed.disagreement,
          observationCount: indexed.observationCount,
          sourceRefs: indexed.sourceRefs,
        }];
      });
  }

  getProfile(id: CanonicalAnimeId): ItemProfile | undefined {
    return this.profiles.get(id);
  }

  searchByFeatureTargets(
    targets: readonly RecommendationFeatureTarget[],
    limit: number,
  ): LocalIndexHit[] {
    this.assertLimit(limit);
    const preferred = targets.filter((target) => target.direction === "prefer");
    const candidateIds = new Set<CanonicalAnimeId>();
    for (const target of preferred) {
      for (const canonicalId of this.featurePostings.get(target.feature) ?? []) {
        candidateIds.add(canonicalId);
      }
    }
    const hits: LocalIndexHit[] = [];
    for (const canonicalId of candidateIds) {
      const features = this.features.get(canonicalId)!;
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
      if (best > 0) hits.push({ canonicalId, score: best, evidenceRefs: [...new Set(refs)].sort() });
    }
    return hits.sort((a, b) => b.score - a.score || a.canonicalId.localeCompare(b.canonicalId)).slice(0, limit);
  }


  /**
   * Retrieve the union of candidates reached by positive preference channels.
   * This deliberately returns no rank score: the downstream matcher evaluates
   * fit, evidence coverage and uncertainty for each cluster independently.
   */
  searchByPreferenceProfile(input: {
    readonly preferences: UserPreferenceProfile;
    readonly aggregates: AggregatedPreferenceProfile;
    readonly explicitTargets?: readonly RecommendationFeatureTarget[];
    readonly limit?: number;
  }): LocalPreferenceFeatureSearchResult {
    validateUserPreferenceProfile(input.preferences);
    if (input.aggregates.schemaVersion !== 1) {
      throw new TypeError("Unsupported preference aggregate schema version");
    }
    validatePreferenceAggregateWindow(input.aggregates.stable, "stable");
    validatePreferenceAggregateWindow(input.aggregates.recent, "recent");
    validatePreferenceAggregateWindow(input.aggregates.session, "session");
    const limit = input.limit ?? 200;
    if (!Number.isInteger(limit) || limit < 1 || limit > 5000) {
      throw new RangeError("Preference retrieval limit must be an integer from 1 to 5000");
    }

    const channels = buildPreferenceChannels(input);
    const candidates = new Map<CanonicalAnimeId, Map<string, LocalPreferenceRetrievalChannel>>();
    let featurePostingVisitCount = 0;
    for (const channel of channels) {
      // Use the inverted posting list rather than scanning every catalogue
      // profile for each preference channel. This keeps lookup work tied to
      // matching feature postings as the catalogue grows.
      for (const canonicalId of this.featurePostings.get(channel.feature) ?? []) {
        featurePostingVisitCount += 1;
        const itemChannels = candidates.get(canonicalId) ?? new Map();
        itemChannels.set(channel.id, channel);
        candidates.set(canonicalId, itemChannels);
      }
    }
    // When the bounded retrieval pool is smaller than the full union, admit
    // candidates covering more distinct positive preference features first.
    // This is a breadth-first retrieval policy, not a relevance score: it uses
    // neither feature magnitude nor cross-channel score blending. Stable IDs
    // break ties so identical inputs remain reproducible.
    // Compute breadth metadata once per candidate. Calculating distinct features
    // inside the sort comparator repeats the same Set construction O(log n) times.
    const ordered = [...candidates.entries()]
      .map(([canonicalId, itemChannels]) => ({
        canonicalId,
        itemChannels,
        matchedFeatureCount: new Set([...itemChannels.values()].map(channel => channel.feature)).size,
      }))
      .sort((left, right) => {
        if (left.matchedFeatureCount !== right.matchedFeatureCount) {
          return right.matchedFeatureCount - left.matchedFeatureCount;
        }
        if (left.itemChannels.size !== right.itemChannels.size) {
          return right.itemChannels.size - left.itemChannels.size;
        }
        return left.canonicalId.localeCompare(right.canonicalId);
      });
    const truncated = ordered.length > limit;
    const hits = ordered.slice(0, limit).map(({ canonicalId, itemChannels }) => {
      const matchedChannels = [...itemChannels.values()].sort((a, b) =>
        a.feature.localeCompare(b.feature) || a.id.localeCompare(b.id),
      );
      const matchedFeatures = [...new Set(matchedChannels.map((channel) => channel.feature))].sort();
      return {
        canonicalId,
        matchedFeatures,
        evidenceRefs: [...new Set(matchedFeatures.flatMap((feature) => {
          const indexed = this.features.get(canonicalId)?.get(feature);
          return indexed ? indexed.sourceRefs : [];
        }))].sort(),
        channels: matchedChannels,
        matchedFeatureCount: matchedFeatures.length,
        matchedChannelCount: matchedChannels.length,
      };
    });
    const indexPostingCount = this.diagnostics.postingCount;
    return {
      hits,
      diagnostics: {
        queryFeatureCount: new Set(channels.map((channel) => channel.feature)).size,
        queriedChannelCount: channels.length,
        candidateCount: hits.length,
        featurePostingVisitCount,
        truncated,
        indexProfileCount: this.profiles.size,
        indexPostingCount,
      },
    };
  }

  searchSimilar(
    anchorIds: readonly CanonicalAnimeId[],
    limit: number,
  ): LocalIndexHit[] {
    return [...this.searchSimilarWithDiagnostics(anchorIds, limit).hits];
  }

  searchSimilarWithDiagnostics(
    anchorIds: readonly CanonicalAnimeId[],
    limit: number,
  ): LocalSimilarSearchResult {
    this.assertLimit(limit);
    const uniqueAnchorIds = [...new Set(anchorIds)];
    const anchors = uniqueAnchorIds
      .map((id) => this.features.get(id))
      .filter((features): features is Map<ItemFeatureKey, IndexedFeature> => Boolean(features));
    if (!anchors.length) {
      return {
        hits: [],
        diagnostics: {
          anchorCount: 0,
          featurePostingVisitCount: 0,
          candidateProfileCount: 0,
          indexProfileCount: this.profiles.size,
        },
      };
    }

    // Weighted Jaccard is zero when two profiles share no indexed feature.
    // Union anchor postings first so unrelated catalogue profiles are never
    // scanned merely to calculate a guaranteed-zero similarity.
    const candidateIds = new Set<CanonicalAnimeId>();
    let featurePostingVisitCount = 0;
    for (const anchor of anchors) {
      for (const feature of anchor.keys()) {
        for (const canonicalId of this.featurePostings.get(feature) ?? []) {
          featurePostingVisitCount += 1;
          candidateIds.add(canonicalId);
        }
      }
    }
    const anchorIdSet = new Set(uniqueAnchorIds);
    const hits: LocalIndexHit[] = [];
    let candidateProfileCount = 0;
    for (const canonicalId of candidateIds) {
      if (anchorIdSet.has(canonicalId)) continue;
      const features = this.features.get(canonicalId);
      if (!features) continue;
      candidateProfileCount += 1;
      const scores = anchors.map((anchor) => weightedJaccard(anchor, features));
      const score = Math.max(...scores);
      if (score > 0) {
        hits.push({
          canonicalId,
          score,
          evidenceRefs: [...new Set([...features.values()].flatMap((feature) => feature.sourceRefs))].sort(),
        });
      }
    }
    hits.sort((a, b) => b.score - a.score || a.canonicalId.localeCompare(b.canonicalId));
    return {
      hits: hits.slice(0, limit),
      diagnostics: {
        anchorCount: anchors.length,
        featurePostingVisitCount,
        candidateProfileCount,
        indexProfileCount: this.profiles.size,
      },
    };
  }

  searchLexical(queryTerms: readonly string[], limit: number): LocalIndexHit[] {
    return [...this.searchLexicalWithDiagnostics(queryTerms, limit).hits];
  }

  searchLexicalWithDiagnostics(
    queryTerms: readonly string[],
    limit: number,
  ): LocalLexicalSearchResult {
    this.assertLimit(limit);
    const terms = [...new Set(queryTerms.flatMap(normaliseSearchTerms))];
    if (!terms.length || this.averageDocumentLength <= 0) {
      return {
        hits: [],
        diagnostics: {
          queryTermCount: terms.length,
          lexicalPostingVisitCount: 0,
          candidateDocumentCount: 0,
          indexDocumentCount: this.lexical.size,
        },
      };
    }

    const candidateIds = new Set<CanonicalAnimeId>();
    let lexicalPostingVisitCount = 0;
    for (const term of terms) {
      for (const canonicalId of this.lexicalPostings.get(term) ?? []) {
        lexicalPostingVisitCount += 1;
        candidateIds.add(canonicalId);
      }
    }

    const k1 = 1.2;
    const b = 0.75;
    const hits: LocalIndexHit[] = [];
    for (const canonicalId of candidateIds) {
      const document = this.lexical.get(canonicalId);
      if (!document) continue;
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
    hits.sort((a, b) => b.score - a.score || a.canonicalId.localeCompare(b.canonicalId));
    return {
      hits: hits.slice(0, limit),
      diagnostics: {
        queryTermCount: terms.length,
        lexicalPostingVisitCount,
        candidateDocumentCount: candidateIds.size,
        indexDocumentCount: this.lexical.size,
      },
    };
  }

  searchRelated(
    anchorIds: readonly CanonicalAnimeId[],
    relations?: readonly AnimeRelationshipType[],
    limit = 20,
  ): LocalIndexHit[] {
    return [...this.searchRelatedWithDiagnostics(anchorIds, relations, limit).hits];
  }

  searchRelatedWithDiagnostics(
    anchorIds: readonly CanonicalAnimeId[],
    relations?: readonly AnimeRelationshipType[],
    limit = 20,
  ): LocalRelationshipSearchResult {
    this.assertLimit(limit);
    const uniqueAnchorIds = [...new Set(anchorIds)];
    const anchorIdSet = new Set(uniqueAnchorIds);
    const allowed = relations ? new Set(relations) : null;
    const hits = new Map<CanonicalAnimeId, {
      score: number;
      refs: Set<string>;
      relations: Set<AnimeRelationshipType>;
    }>();
    let relationshipEdgeVisitCount = 0;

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

    for (const anchorId of uniqueAnchorIds) {
      const anchor = this.profiles.get(anchorId);
      for (const relationship of anchor?.relationships ?? []) {
        relationshipEdgeVisitCount += 1;
        if (!relationship.conflict) {
          add(relationship.target, relationship.relation, relationship.confidence, relationship.sourceRef);
        }
      }
      for (const incoming of this.incomingRelationships.get(anchorId) ?? []) {
        relationshipEdgeVisitCount += 1;
        const relationship = incoming.relationship;
        if (!relationship.conflict) {
          add(incoming.sourceId, relationship.relation, relationship.confidence, relationship.sourceRef);
        }
      }
    }

    const hitsList = [...hits.entries()]
      .filter(([id]) => !anchorIdSet.has(id))
      .map(([canonicalId, value]) => ({
        canonicalId,
        score: value.score,
        evidenceRefs: [...value.refs],
        relationTypes: [...value.relations],
      }))
      .sort((a, b) => b.score - a.score || a.canonicalId.localeCompare(b.canonicalId));
    return {
      hits: hitsList.slice(0, limit),
      diagnostics: {
        anchorCount: uniqueAnchorIds.length,
        relationshipEdgeVisitCount,
        candidateProfileCount: hitsList.length,
        indexProfileCount: this.profiles.size,
      },
    };
  }
  private indexFeatures(profile: ItemProfile): {
    features: Map<ItemFeatureKey, IndexedFeature>;
    acceptedObservationCount: number;
    multiSourceFeatureCount: number;
    deduplicatedObservationCount: number;
  } {
    const summary = summariseFeatureEvidence({
      observations: profile.features,
      eligibleSources: this.policy.eligibleFeatureSources ??
        DEFAULT_LOCAL_INDEX_POLICY.eligibleFeatureSources!,
      minimumConfidence: this.policy.minimumFeatureConfidence,
      minimumCoverage: this.policy.minimumFeatureCoverage,
    });
    return {
      features: new Map(summary.features),
      ...summary.diagnostics,
    };
  }

  private indexLexical(profile: ItemProfile): LexicalDocument {
    const fields = new Map<string, string>();
    for (const fact of profile.facts) {
      if ((fact.field === "title" || fact.field === "synopsis" || fact.field === "genres" || fact.field === "tags") && typeof fact.value === "string") {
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
    const genreLength = addTerms("genres", 1.5);
    const tagLength = addTerms("tags", 1);
    const length = titleLength * 3 + synopsisLength + genreLength * 1.5 + tagLength;
    return { termFrequency: terms, length, fields, termEvidenceRefs };
  }

  private assertLimit(limit: number): void {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new RangeError("Local index limit must be an integer from 1 to 500");
    }
  }
}
