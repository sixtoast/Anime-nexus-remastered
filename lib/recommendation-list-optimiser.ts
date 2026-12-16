import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  validateItemProfile,
  type ItemProfile,
} from "./domain/recommendation.ts";
import { summariseCandidateFeatures } from "./preference-matching.ts";

export interface RecommendationListCandidate {
  readonly item: ItemProfile;
  /** Caller-supplied, normalised relevance estimate. This module does not calibrate it. */
  readonly relevanceScore: number;
}

export interface RecommendationListOptimisationPolicy {
  readonly policyVersion: string;
  readonly maxItems: number;
  /** Null disables franchise caps, useful for explicit watch-order requests. */
  readonly maxPerFranchise: number | null;
  /** Explicit MMR penalty. No default is provided before human-labelled calibration. */
  readonly diversityWeight: number;
  readonly minimumRelevance: number;
  readonly relationshipConfidenceThreshold: number;
  readonly minimumComparableFeatures: number;
}

export interface RecommendationListSelection {
  readonly candidateId: CanonicalAnimeId;
  readonly position: number;
  readonly relevanceScore: number;
  readonly similarityToSelected: number | null;
  readonly diversityPenalty: number;
  readonly selectionScore: number;
  readonly franchiseKey: CanonicalAnimeId | null;
}

export interface RecommendationListOptimisationResult {
  readonly schemaVersion: 1;
  readonly policyVersion: string;
  readonly selected: readonly RecommendationListSelection[];
  readonly diagnostics: {
    readonly inputCandidateCount: number;
    readonly uniqueCandidateCount: number;
    readonly duplicateCandidateCount: number;
    readonly belowMinimumRelevanceCount: number;
    readonly franchiseCapRejectedCount: number;
    readonly unselectedCandidateCount: number;
  };
}

const FRANCHISE_RELATIONS = new Set([
  "sequel",
  "prequel",
  "parent",
  "side-story",
  "spin-off",
  "same-franchise",
]);

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

function assertPolicy(policy: RecommendationListOptimisationPolicy): void {
  if (!policy.policyVersion.trim() || policy.policyVersion.length > 64) {
    throw new TypeError("policyVersion must be a non-empty string of at most 64 characters");
  }
  if (!Number.isSafeInteger(policy.maxItems) || policy.maxItems < 1) {
    throw new RangeError("maxItems must be a positive safe integer");
  }
  if (policy.maxPerFranchise !== null &&
      (!Number.isSafeInteger(policy.maxPerFranchise) || policy.maxPerFranchise < 1)) {
    throw new RangeError("maxPerFranchise must be null or a positive safe integer");
  }
  assertUnit(policy.diversityWeight, "diversityWeight");
  assertUnit(policy.minimumRelevance, "minimumRelevance");
  assertUnit(policy.relationshipConfidenceThreshold, "relationshipConfidenceThreshold");
  if (!Number.isSafeInteger(policy.minimumComparableFeatures) ||
      policy.minimumComparableFeatures < 1) {
    throw new RangeError("minimumComparableFeatures must be a positive safe integer");
  }
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map(key =>
    `${JSON.stringify(key)}:${stableStringify(record[key])}`,
  ).join(",")}}`;
}

function deduplicateCandidates(
  candidates: readonly RecommendationListCandidate[],
): RecommendationListCandidate[] {
  for (const candidate of candidates) {
    assertUnit(candidate.relevanceScore, "relevanceScore");
    validateItemProfile(candidate.item);
  }
  const sorted = [...candidates].sort((left, right) =>
    right.relevanceScore - left.relevanceScore ||
    right.item.profileUpdatedAt.localeCompare(left.item.profileUpdatedAt) ||
    stableStringify(left.item).localeCompare(stableStringify(right.item)),
  );
  const seen = new Set<CanonicalAnimeId>();
  return sorted.filter(candidate => {
    if (seen.has(candidate.item.canonicalId)) return false;
    seen.add(candidate.item.canonicalId);
    return true;
  });
}

function buildFranchiseKeys(
  candidates: readonly RecommendationListCandidate[],
  confidenceThreshold: number,
): ReadonlyMap<CanonicalAnimeId, CanonicalAnimeId> {
  const parent = new Map<CanonicalAnimeId, CanonicalAnimeId>();
  for (const candidate of candidates) parent.set(candidate.item.canonicalId, candidate.item.canonicalId);

  const find = (id: CanonicalAnimeId): CanonicalAnimeId => {
    const current = parent.get(id);
    if (!current) return id;
    if (current === id) return id;
    const root = find(current);
    parent.set(id, root);
    return root;
  };

  const union = (left: CanonicalAnimeId, right: CanonicalAnimeId): void => {
    if (!parent.has(left) || !parent.has(right)) return;
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot === rightRoot) return;
    if (leftRoot.localeCompare(rightRoot) <= 0) parent.set(rightRoot, leftRoot);
    else parent.set(leftRoot, rightRoot);
  };

  for (const candidate of candidates) {
    for (const relationship of candidate.item.relationships) {
      if (relationship.conflict ||
          relationship.confidence < confidenceThreshold ||
          !FRANCHISE_RELATIONS.has(relationship.relation)) continue;
      union(candidate.item.canonicalId, relationship.target);
    }
  }

  const componentSizes = new Map<CanonicalAnimeId, number>();
  for (const id of parent.keys()) {
    const root = find(id);
    componentSizes.set(root, (componentSizes.get(root) ?? 0) + 1);
  }

  const keys = new Map<CanonicalAnimeId, CanonicalAnimeId>();
  for (const id of parent.keys()) {
    const root = find(id);
    if ((componentSizes.get(root) ?? 0) > 1) keys.set(id, root);
  }
  return keys;
}

function featureSimilarity(
  left: ItemProfile,
  right: ItemProfile,
  minimumComparableFeatures: number,
): number | null {
  const leftFeatures = summariseCandidateFeatures(left);
  const rightFeatures = summariseCandidateFeatures(right);
  let weightedSimilarity = 0;
  let totalWeight = 0;
  let comparableCount = 0;

  for (const [feature, leftObservation] of leftFeatures) {
    const rightObservation = rightFeatures.get(feature);
    if (!rightObservation) continue;
    const weight = Math.min(
      leftObservation.confidence * leftObservation.coverage,
      rightObservation.confidence * rightObservation.coverage,
    );
    if (weight <= 0) continue;
    const similarity = 1 - Math.abs(leftObservation.value - rightObservation.value);
    weightedSimilarity += similarity * weight;
    totalWeight += weight;
    comparableCount += 1;
  }

  if (comparableCount < minimumComparableFeatures || totalWeight <= 0) return null;
  return weightedSimilarity / totalWeight;
}

/**
 * Deterministic greedy MMR list optimisation. It preserves the incoming
 * relevance score, applies only explicitly supplied policy values, and never
 * treats missing feature evidence as a novelty bonus.
 */
export function optimiseRecommendationList(input: {
  readonly candidates: readonly RecommendationListCandidate[];
  readonly policy: RecommendationListOptimisationPolicy;
}): RecommendationListOptimisationResult {
  assertPolicy(input.policy);
  const unique = deduplicateCandidates(input.candidates);
  const belowMinimum = unique.filter(candidate =>
    candidate.relevanceScore < input.policy.minimumRelevance,
  );
  const pool = unique.filter(candidate =>
    candidate.relevanceScore >= input.policy.minimumRelevance,
  );
  const franchiseKeys = buildFranchiseKeys(
    pool,
    input.policy.relationshipConfidenceThreshold,
  );
  const remaining = new Map(pool.map(candidate => [candidate.item.canonicalId, candidate]));
  const franchiseCounts = new Map<CanonicalAnimeId, number>();
  const franchiseCapRejected = new Set<CanonicalAnimeId>();
  const selected: RecommendationListSelection[] = [];

  while (selected.length < input.policy.maxItems && remaining.size > 0) {
    const eligible: RecommendationListCandidate[] = [];
    for (const candidate of remaining.values()) {
      const franchiseKey = franchiseKeys.get(candidate.item.canonicalId);
      if (franchiseKey && input.policy.maxPerFranchise !== null &&
          (franchiseCounts.get(franchiseKey) ?? 0) >= input.policy.maxPerFranchise) {
        franchiseCapRejected.add(candidate.item.canonicalId);
        continue;
      }
      eligible.push(candidate);
    }
    if (eligible.length === 0) break;

    const scored = eligible.map(candidate => {
      const similarities = selected.flatMap(selection => {
        const selectedCandidate = pool.find(item => item.item.canonicalId === selection.candidateId);
        if (!selectedCandidate) return [];
        const similarity = featureSimilarity(
          candidate.item,
          selectedCandidate.item,
          input.policy.minimumComparableFeatures,
        );
        return similarity === null ? [] : [similarity];
      });
      const similarityToSelected = similarities.length > 0 ? Math.max(...similarities) : null;
      const diversityPenalty = similarityToSelected === null
        ? 0
        : input.policy.diversityWeight * similarityToSelected;
      return {
        candidate,
        similarityToSelected,
        diversityPenalty,
        selectionScore: candidate.relevanceScore - diversityPenalty,
      };
    });

    // Missing comparison evidence is not evidence of diversity. Defer candidates
    // that cannot be compared with any selected item while comparable candidates
    // remain; once that pool is exhausted, fill by relevance as normal.
    const comparable = scored.filter(item => item.similarityToSelected !== null);
    const selectionPool = comparable.length > 0 ? comparable : scored;
    const ordered = selectionPool.sort((left, right) =>
      right.selectionScore - left.selectionScore ||
      right.candidate.relevanceScore - left.candidate.relevanceScore ||
      left.candidate.item.canonicalId.localeCompare(right.candidate.item.canonicalId),
    );

    const chosen = ordered[0];
    if (!chosen) break;
    const id = chosen.candidate.item.canonicalId;
    const franchiseKey = franchiseKeys.get(id) ?? null;
    selected.push({
      candidateId: id,
      position: selected.length,
      relevanceScore: chosen.candidate.relevanceScore,
      similarityToSelected: chosen.similarityToSelected,
      diversityPenalty: chosen.diversityPenalty,
      selectionScore: chosen.selectionScore,
      franchiseKey,
    });
    remaining.delete(id);
    if (franchiseKey) {
      franchiseCounts.set(franchiseKey, (franchiseCounts.get(franchiseKey) ?? 0) + 1);
    }
  }

  return {
    schemaVersion: 1,
    policyVersion: input.policy.policyVersion,
    selected,
    diagnostics: {
      inputCandidateCount: input.candidates.length,
      uniqueCandidateCount: unique.length,
      duplicateCandidateCount: input.candidates.length - unique.length,
      belowMinimumRelevanceCount: belowMinimum.length,
      franchiseCapRejectedCount: franchiseCapRejected.size,
      unselectedCandidateCount: pool.length - selected.length,
    },
  };
}
