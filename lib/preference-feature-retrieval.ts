import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  validateUserPreferenceProfile,
  type FeatureEvidenceSource,
  type ItemFeatureKey,
  type ItemProfile,
  type RecommendationFeatureTarget,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import {
  DEFAULT_LOCAL_INDEX_POLICY,
  LocalAnimeIndex,
  type LocalFeaturePosting,
} from "./local-anime-index.ts";
import type {
  AggregatedPreferenceProfile,
  PreferenceWindowAggregate,
} from "./recommendation-preferences.ts";

export interface ItemFeatureIndexPolicy {
  readonly minimumConfidence: number;
  readonly minimumCoverage: number;
  readonly eligibleSources: readonly FeatureEvidenceSource[];
}

/** Compatibility alias: all retrieval channels now share the same local index. */
export type ItemFeatureIndex = LocalAnimeIndex;
export type IndexedFeaturePosting = LocalFeaturePosting;

export const DEFAULT_ITEM_FEATURE_INDEX_POLICY: ItemFeatureIndexPolicy = {
  minimumConfidence: DEFAULT_LOCAL_INDEX_POLICY.minimumFeatureConfidence,
  minimumCoverage: DEFAULT_LOCAL_INDEX_POLICY.minimumFeatureCoverage,
  eligibleSources: DEFAULT_LOCAL_INDEX_POLICY.eligibleSources,
};

/** Compatibility builder; returns the unified index rather than a second index structure. */
export function buildItemFeatureIndex(input: {
  readonly profiles: readonly ItemProfile[];
  readonly policy?: ItemFeatureIndexPolicy;
}): ItemFeatureIndex {
  const policy = input.policy ?? DEFAULT_ITEM_FEATURE_INDEX_POLICY;
  return new LocalAnimeIndex(input.profiles, {
    ...DEFAULT_LOCAL_INDEX_POLICY,
    minimumFeatureConfidence: policy.minimumConfidence,
    minimumFeatureCoverage: policy.minimumCoverage,
    eligibleSources: policy.eligibleSources,
  });
}

export interface PreferenceRetrievalChannel {
  readonly id: string;
  readonly kind: "taste-cluster" | "stable" | "recent" | "session" | "explicit-target";
  readonly feature: ItemFeatureKey;
  readonly preferenceConfidence: number;
}

export interface RetrievedFeatureCandidate {
  readonly itemId: CanonicalAnimeId;
  readonly matchedFeatures: readonly ItemFeatureKey[];
  readonly channels: readonly PreferenceRetrievalChannel[];
  readonly matchedFeatureCount: number;
  readonly matchedChannelCount: number;
  readonly evidenceRefs: readonly string[];
}

export interface PreferenceFeatureRetrievalResult {
  readonly schemaVersion: 1;
  readonly candidates: readonly RetrievedFeatureCandidate[];
  readonly diagnostics: {
    readonly queryFeatureCount: number;
    readonly queriedChannelCount: number;
    readonly candidateCount: number;
    readonly truncated: boolean;
    readonly indexProfileCount: number;
    readonly indexPostingCount: number;
  };
}

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

function aggregateChannels(
  window: PreferenceWindowAggregate,
  kind: "stable" | "recent" | "session",
): PreferenceRetrievalChannel[] {
  return window.features.flatMap((feature) => {
    if (feature.balance === null || feature.balance <= 0 ||
        feature.meanEvidenceConfidence === null) return [];
    return [{
      id: `${kind}:${feature.feature}`,
      kind,
      feature: feature.feature,
      preferenceConfidence: feature.balance * feature.meanEvidenceConfidence,
    }];
  });
}

function validateAggregateWindow(window: PreferenceWindowAggregate, expectedName: string): void {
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

function queryChannels(input: {
  preferences: UserPreferenceProfile;
  aggregates: AggregatedPreferenceProfile;
  explicitTargets?: readonly RecommendationFeatureTarget[];
}): PreferenceRetrievalChannel[] {
  const channels: PreferenceRetrievalChannel[] = [];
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
  channels.push(...aggregateChannels(input.aggregates.stable, "stable"));
  channels.push(...aggregateChannels(input.aggregates.recent, "recent"));
  channels.push(...aggregateChannels(input.aggregates.session, "session"));
  for (const target of input.explicitTargets ?? []) {
    if (target.direction !== "prefer") continue;
    channels.push({
      id: `explicit:${target.feature}`,
      kind: "explicit-target",
      feature: target.feature,
      preferenceConfidence: target.importance === "strong" ? 1 : 0.75,
    });
  }
  const unique = new Map<string, PreferenceRetrievalChannel>();
  for (const channel of channels) {
    const existing = unique.get(channel.id);
    if (!existing || channel.preferenceConfidence > existing.preferenceConfidence) {
      unique.set(channel.id, channel);
    }
  }
  return [...unique.values()].sort((a, b) =>
    a.feature.localeCompare(b.feature) || a.id.localeCompare(b.id),
  );
}

/**
 * Union candidates from distinct positive-preference channels. This is retrieval,
 * not ranking: candidate order is canonical-ID order and no relevance score is
 * fabricated before the feature matcher and evaluation stages.
 */
export function retrieveByPreferenceFeatures(input: {
  readonly index: ItemFeatureIndex;
  readonly preferences: UserPreferenceProfile;
  readonly aggregates: AggregatedPreferenceProfile;
  readonly explicitTargets?: readonly RecommendationFeatureTarget[];
  readonly limit?: number;
}): PreferenceFeatureRetrievalResult {
  if (input.index.schemaVersion !== 1 ||
      input.preferences.schemaVersion !== 1 ||
      input.aggregates.schemaVersion !== 1) {
    throw new TypeError("Unsupported feature retrieval schema version");
  }
  validateUserPreferenceProfile(input.preferences);
  validateAggregateWindow(input.aggregates.stable, "stable");
  validateAggregateWindow(input.aggregates.recent, "recent");
  validateAggregateWindow(input.aggregates.session, "session");
  const limit = input.limit ?? 200;
  if (!Number.isInteger(limit) || limit < 1 || limit > 5000) {
    throw new RangeError("Feature retrieval limit must be an integer from 1 to 5000");
  }
  const channels = queryChannels({
    preferences: input.preferences,
    aggregates: input.aggregates,
    explicitTargets: input.explicitTargets,
  });
  const candidates = new Map<CanonicalAnimeId, {
    channels: Map<string, PreferenceRetrievalChannel>;
    evidenceRefs: Set<string>;
  }>();
  for (const channel of channels) {
    const postings = input.index.getFeaturePostings(channel.feature);
    for (const posting of postings) {
      const item = candidates.get(posting.itemId) ?? {
        channels: new Map<string, PreferenceRetrievalChannel>(),
        evidenceRefs: new Set<string>(),
      };
      item.channels.set(channel.id, channel);
      for (const ref of posting.sourceRefs) item.evidenceRefs.add(ref);
      candidates.set(posting.itemId, item);
    }
  }
  const ordered = [...candidates.entries()].sort(([a], [b]) => a.localeCompare(b));
  const truncated = ordered.length > limit;
  const selected = ordered.slice(0, limit).map(([itemId, item]) => {
    const matchedChannels = [...item.channels.values()].sort((a, b) =>
      a.feature.localeCompare(b.feature) || a.id.localeCompare(b.id),
    );
    const matchedFeatures = [...new Set(matchedChannels.map((channel) => channel.feature))].sort();
    return {
      itemId,
      matchedFeatures,
      channels: matchedChannels,
      matchedFeatureCount: matchedFeatures.length,
      matchedChannelCount: matchedChannels.length,
      evidenceRefs: [...item.evidenceRefs].sort(),
    };
  });
  return {
    schemaVersion: 1,
    candidates: selected,
    diagnostics: {
      queryFeatureCount: new Set(channels.map((channel) => channel.feature)).size,
      queriedChannelCount: channels.length,
      candidateCount: selected.length,
      truncated,
      indexProfileCount: input.index.diagnostics.indexedProfileCount,
      indexPostingCount: input.index.diagnostics.postingCount,
    },
  };
}
