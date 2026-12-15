import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  validateItemProfile,
  type FeatureEvidenceSource,
  type ItemFeatureKey,
  type ItemProfile,
  type PreferenceCluster,
  createPreferenceEvidence,
  type PreferenceEvidence,
} from "./domain/recommendation.ts";

export interface TasteClusterPolicy {
  readonly minimumSharedItems: number;
  readonly minimumJaccard: number;
  readonly minimumFeatureConfidence: number;
  readonly minimumFeatureCoverage: number;
  readonly minimumFeatureIntensity: number;
  readonly eligibleFeatureSources: readonly FeatureEvidenceSource[];
  readonly maximumClusters: number;
}

export const DEFAULT_TASTE_CLUSTER_POLICY: TasteClusterPolicy = {
  minimumSharedItems: 2,
  minimumJaccard: 0.5,
  minimumFeatureConfidence: 0.7,
  minimumFeatureCoverage: 0.4,
  minimumFeatureIntensity: 0.55,
  // Avoid uncalibrated synopsis/derived heuristics as cluster evidence by default.
  eligibleFeatureSources: ["provider-tag", "structured-metadata", "human-annotation"],
  maximumClusters: 64,
};

export interface TasteClusterDiagnostics {
  readonly positiveLikeItemCount: number;
  readonly contestedItemCount: number;
  readonly profiledPositiveItemCount: number;
  readonly eligibleFeatureCount: number;
  readonly qualifyingPairCount: number;
  readonly generatedClusterCount: number;
  readonly truncated: boolean;
  readonly abstained: boolean;
}

export interface TasteClusterBuildResult {
  readonly clusters: readonly PreferenceCluster[];
  readonly isolatedFeatures: readonly ItemFeatureKey[];
  readonly diagnostics: TasteClusterDiagnostics;
}

interface LikeSignal {
  readonly weight: number;
  readonly occurredAt: string;
  readonly sourceEventId: string;
}

interface FeatureSignal {
  readonly intensity: number;
  readonly confidence: number;
  readonly coverage: number;
}

function assertPolicy(policy: TasteClusterPolicy): void {
  if (!Number.isInteger(policy.minimumSharedItems) || policy.minimumSharedItems < 2) {
    throw new RangeError("minimumSharedItems must be an integer of at least two");
  }
  if (!Number.isInteger(policy.maximumClusters) || policy.maximumClusters < 1) {
    throw new RangeError("maximumClusters must be a positive integer");
  }
  for (const [key, value] of Object.entries(policy)) {
    if (key === "minimumSharedItems" || key === "maximumClusters" || key === "eligibleFeatureSources") continue;
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new RangeError(`${key} must be between 0 and 1`);
    }
  }
  if (policy.minimumJaccard <= 0) {
    throw new RangeError("minimumJaccard must be greater than zero");
  }
}

function featureIntensity(profileFeature: ItemProfile["features"][number]): number | null {
  if (profileFeature.value.kind === "scaled") return profileFeature.value.value;
  if (profileFeature.value.kind === "boolean") return profileFeature.value.value ? 1 : 0;
  // Categorical features are not comparable until a feature-specific distance
  // contract exists; do not invent an ordinal scale for them.
  return null;
}

function intersection<T>(left: ReadonlySet<T>, right: ReadonlySet<T>): Set<T> {
  return new Set([...left].filter((item) => right.has(item)));
}

function jaccard<T>(left: ReadonlySet<T>, right: ReadonlySet<T>): number {
  const unionSize = new Set([...left, ...right]).size;
  return unionSize === 0 ? 0 : intersection(left, right).size / unionSize;
}

function maximalCliques(
  nodes: readonly ItemFeatureKey[],
  adjacency: ReadonlyMap<ItemFeatureKey, ReadonlySet<ItemFeatureKey>>,
): ItemFeatureKey[][] {
  const results: ItemFeatureKey[][] = [];
  const visit = (
    current: ItemFeatureKey[],
    possible: Set<ItemFeatureKey>,
    excluded: Set<ItemFeatureKey>,
  ): void => {
    if (possible.size === 0 && excluded.size === 0) {
      if (current.length >= 2) results.push([...current].sort());
      return;
    }
    const pivot = [...possible, ...excluded].sort()[0];
    const pivotNeighbours = pivot ? adjacency.get(pivot) ?? new Set<ItemFeatureKey>() : new Set<ItemFeatureKey>();
    const candidates = [...possible].filter((node) => !pivotNeighbours.has(node)).sort();
    for (const node of candidates) {
      const neighbours = adjacency.get(node) ?? new Set<ItemFeatureKey>();
      visit(
        [...current, node],
        intersection(possible, neighbours),
        intersection(excluded, neighbours),
      );
      possible.delete(node);
      excluded.add(node);
    }
  };
  visit([], new Set(nodes), new Set());
  return results;
}

/**
 * Build overlapping, conservative taste clusters from features that repeatedly
 * co-occur in explicitly liked titles. Completion, exposure and inferred ratings
 * are deliberately not used as positive seeds.
 */
export function buildTasteClusters(input: {
  readonly evidence: readonly PreferenceEvidence[];
  readonly itemProfiles: readonly ItemProfile[];
  readonly policy?: TasteClusterPolicy;
}): TasteClusterBuildResult {
  const policy = input.policy ?? DEFAULT_TASTE_CLUSTER_POLICY;
  assertPolicy(policy);

  const eventIds = new Set<string>();
  const positiveLikes = new Map<CanonicalAnimeId, LikeSignal>();
  const contestedItems = new Set<CanonicalAnimeId>();

  for (const evidence of input.evidence) {
    const validatedEvidence = createPreferenceEvidence({
      ...evidence,
      direction: evidence.direction,
    });
    if (validatedEvidence.evidenceClass !== evidence.evidenceClass) {
      throw new TypeError("Preference evidence class conflicts with its source event");
    }
    if (eventIds.has(evidence.sourceEventId)) {
      throw new TypeError(`Duplicate preference sourceEventId: ${evidence.sourceEventId}`);
    }
    eventIds.add(evidence.sourceEventId);
    if (!Number.isFinite(Date.parse(evidence.occurredAt))) {
      throw new TypeError("Preference evidence contains an invalid occurredAt timestamp");
    }
    if (evidence.event === "explicit-dislike" ||
        (evidence.event === "drop" && Boolean(evidence.reason)) ||
        (evidence.event === "reason-feedback" && Boolean(evidence.reason))) {
      contestedItems.add(evidence.itemId);
    }
    if (evidence.event === "explicit-like") {
      const weight = evidence.strength * evidence.confidence;
      if (weight <= 0) continue;
      const previous = positiveLikes.get(evidence.itemId);
      if (!previous || weight > previous.weight ||
          (weight === previous.weight && (
            Date.parse(evidence.occurredAt) > Date.parse(previous.occurredAt) ||
            (evidence.occurredAt === previous.occurredAt &&
              evidence.sourceEventId.localeCompare(previous.sourceEventId) < 0)
          ))) {
        positiveLikes.set(evidence.itemId, {
          weight,
          occurredAt: evidence.occurredAt,
          sourceEventId: evidence.sourceEventId,
        });
      }
    }
  }

  for (const itemId of contestedItems) positiveLikes.delete(itemId);

  const profiles = new Map<CanonicalAnimeId, ItemProfile>();
  for (const profile of input.itemProfiles) {
    validateItemProfile(profile);
    if (profiles.has(profile.canonicalId)) {
      throw new TypeError(`Duplicate item profile: ${profile.canonicalId}`);
    }
    profiles.set(profile.canonicalId, profile);
  }

  const itemFeatures = new Map<CanonicalAnimeId, Map<ItemFeatureKey, FeatureSignal>>();
  for (const [itemId, like] of positiveLikes) {
    if (like.weight <= 0) continue;
    const profile = profiles.get(itemId);
    if (!profile) continue;
    const selected = new Map<ItemFeatureKey, FeatureSignal>();
    for (const feature of profile.features) {
      const intensity = featureIntensity(feature);
      if (intensity === null ||
          !policy.eligibleFeatureSources.includes(feature.source) ||
          feature.confidence < policy.minimumFeatureConfidence ||
          feature.coverage < policy.minimumFeatureCoverage ||
          intensity < policy.minimumFeatureIntensity) continue;
      const signal = {
        intensity,
        confidence: feature.confidence,
        coverage: feature.coverage,
      };
      const existing = selected.get(feature.feature);
      if (!existing || signal.confidence * signal.coverage >
          existing.confidence * existing.coverage) {
        selected.set(feature.feature, signal);
      }
    }
    if (selected.size > 0) itemFeatures.set(itemId, selected);
  }

  const itemSets = new Map<ItemFeatureKey, Set<CanonicalAnimeId>>();
  for (const [itemId, features] of itemFeatures) {
    for (const feature of features.keys()) {
      const items = itemSets.get(feature) ?? new Set<CanonicalAnimeId>();
      items.add(itemId);
      itemSets.set(feature, items);
    }
  }

  const nodes = [...itemSets.keys()].sort();
  const adjacency = new Map<ItemFeatureKey, Set<ItemFeatureKey>>(
    nodes.map((node) => [node, new Set<ItemFeatureKey>()]),
  );
  let qualifyingPairCount = 0;
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const left = nodes[i];
      const right = nodes[j];
      const shared = intersection(itemSets.get(left)!, itemSets.get(right)!);
      const similarity = jaccard(itemSets.get(left)!, itemSets.get(right)!);
      if (shared.size < policy.minimumSharedItems || similarity < policy.minimumJaccard) continue;
      adjacency.get(left)!.add(right);
      adjacency.get(right)!.add(left);
      qualifyingPairCount += 1;
    }
  }

  const cliqueCandidates = maximalCliques(nodes, adjacency)
    .map((features) => {
      let sharedItems = new Set(itemSets.get(features[0]) ?? []);
      for (const feature of features.slice(1)) {
        sharedItems = intersection(sharedItems, itemSets.get(feature) ?? new Set());
      }
      const supportingItems = [...sharedItems].filter((itemId) =>
        (positiveLikes.get(itemId)?.weight ?? 0) > 0,
      );
      if (supportingItems.length < policy.minimumSharedItems) return null;
      const pairSimilarities: number[] = [];
      for (let i = 0; i < features.length; i += 1) {
        for (let j = i + 1; j < features.length; j += 1) {
          pairSimilarities.push(jaccard(itemSets.get(features[i])!, itemSets.get(features[j])!));
        }
      }
      const cohesion = pairSimilarities.reduce((sum, value) => sum + value, 0) / pairSimilarities.length;
      return { features, supportingItems, cohesion };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) =>
      b.supportingItems.length - a.supportingItems.length ||
      b.cohesion - a.cohesion ||
      a.features.join("|").localeCompare(b.features.join("|")),
    );

  const truncated = cliqueCandidates.length > policy.maximumClusters;
  const selectedCandidates = cliqueCandidates.slice(0, policy.maximumClusters);
  const clusters: PreferenceCluster[] = selectedCandidates.map((candidate) => {
    const clusterFeatures = candidate.features.map((feature): PreferenceCluster["features"][number] => {
      const values = candidate.supportingItems.map((itemId) => ({
        feature: itemFeatures.get(itemId)!.get(feature)!,
        like: positiveLikes.get(itemId)!,
      }));
      const totalWeight = values.reduce((sum, item) =>
        sum + item.like.weight * item.feature.confidence * item.feature.coverage, 0);
      const weightedIntensity = values.reduce((sum, item) =>
        sum + item.feature.intensity * item.like.weight * item.feature.confidence * item.feature.coverage, 0);
      const weightedConfidence = values.reduce((sum, item) =>
        sum + item.feature.confidence * item.like.weight, 0);
      const confidenceWeight = values.reduce((sum, item) => sum + item.like.weight, 0);
      return {
        feature,
        direction: "prefer",
        strength: totalWeight > 0 ? weightedIntensity / totalWeight : 0,
        evidenceCount: new Set(candidate.supportingItems).size,
        confidence: confidenceWeight > 0 ? weightedConfidence / confidenceWeight : 0,
      };
    });
    const lastActiveAt = candidate.supportingItems
      .map((itemId) => positiveLikes.get(itemId)!.occurredAt)
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    return {
      id: `taste:${candidate.features.join("+")}`,
      label: candidate.features.join(" + "),
      features: clusterFeatures,
      supportingItemCount: candidate.supportingItems.length,
      cohesion: candidate.cohesion,
      lastActiveAt,
      supportingEventIds: candidate.supportingItems
        .map(itemId => positiveLikes.get(itemId)!.sourceEventId)
        .sort(),
    };
  });

  const clusteredFeatures = new Set(clusters.flatMap((cluster) =>
    cluster.features.map((feature) => feature.feature),
  ));
  const isolatedFeatures = nodes.filter((feature) => !clusteredFeatures.has(feature));
  return {
    clusters,
    isolatedFeatures,
    diagnostics: {
      positiveLikeItemCount: positiveLikes.size,
      contestedItemCount: contestedItems.size,
      profiledPositiveItemCount: itemFeatures.size,
      eligibleFeatureCount: nodes.length,
      qualifyingPairCount,
      generatedClusterCount: clusters.length,
      truncated,
      abstained: clusters.length === 0,
    },
  };
}
