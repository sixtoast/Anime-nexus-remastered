import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  validateItemProfile,
  validateUserPreferenceProfile,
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

export interface ItemFeatureIndexPolicy {
  readonly minimumConfidence: number;
  readonly minimumCoverage: number;
  readonly eligibleSources: readonly FeatureEvidenceSource[];
}

export const DEFAULT_ITEM_FEATURE_INDEX_POLICY: ItemFeatureIndexPolicy = {
  minimumConfidence: 0.55,
  minimumCoverage: 0.25,
  eligibleSources: ["provider-tag", "structured-metadata", "human-annotation"],
};

export interface IndexedFeaturePosting {
  readonly itemId: CanonicalAnimeId;
  readonly confidence: number;
  readonly coverage: number;
  readonly observationCount: number;
  readonly sourceRefs: readonly string[];
}

export interface ItemFeatureIndex {
  readonly schemaVersion: 1;
  readonly profiles: ReadonlyMap<CanonicalAnimeId, ItemProfile>;
  readonly postings: ReadonlyMap<ItemFeatureKey, readonly IndexedFeaturePosting[]>;
  readonly diagnostics: {
    readonly inputProfileCount: number;
    readonly indexedProfileCount: number;
    readonly indexedFeatureCount: number;
    readonly postingCount: number;
    readonly skippedFeatureObservationCount: number;
  };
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

function validateIndexPolicy(policy: ItemFeatureIndexPolicy): void {
  assertUnit(policy.minimumConfidence, "Index minimumConfidence");
  assertUnit(policy.minimumCoverage, "Index minimumCoverage");
}

function buildPostings(
  profile: ItemProfile,
  policy: ItemFeatureIndexPolicy,
): { postings: Map<ItemFeatureKey, IndexedFeaturePosting>; skipped: number } {
  const grouped = new Map<ItemFeatureKey, Array<{ confidence: number; coverage: number; sourceRef: string }>>();
  let skipped = 0;
  for (const feature of profile.features) {
    if (
      feature.value.kind === "categorical" ||
      !policy.eligibleSources.includes(feature.source)
    ) {
      skipped += 1;
      continue;
    }
    if (feature.confidence < policy.minimumConfidence ||
        feature.coverage < policy.minimumCoverage) {
      skipped += 1;
      continue;
    }
    const observations = grouped.get(feature.feature) ?? [];
    observations.push({
      confidence: feature.confidence,
      coverage: feature.coverage,
      sourceRef: feature.sourceRef,
    });
    grouped.set(feature.feature, observations);
  }
  const postings = new Map<ItemFeatureKey, IndexedFeaturePosting>();
  for (const [feature, observations] of grouped) {
    // Do not sum source coverage or count multiple sources as independent votes.
    const coverage = Math.max(...observations.map((item) => item.coverage));
    const confidence = observations.reduce(
      (sum, item) => sum + item.confidence * item.coverage,
      0,
    ) / observations.reduce((sum, item) => sum + item.coverage, 0);
    postings.set(feature, {
      itemId: profile.canonicalId,
      confidence,
      coverage,
      observationCount: observations.length,
      sourceRefs: [...new Set(observations.map((item) => item.sourceRef))].sort(),
    });
  }
  return { postings, skipped };
}

/** Build a deterministic inverted index from validated, provider-neutral profiles. */
export function buildItemFeatureIndex(input: {
  readonly profiles: readonly ItemProfile[];
  readonly policy?: ItemFeatureIndexPolicy;
}): ItemFeatureIndex {
  const policy = input.policy ?? DEFAULT_ITEM_FEATURE_INDEX_POLICY;
  validateIndexPolicy(policy);
  const profiles = new Map<CanonicalAnimeId, ItemProfile>();
  const postings = new Map<ItemFeatureKey, IndexedFeaturePosting[]>();
  let skippedFeatureObservationCount = 0;

  for (const profile of input.profiles) {
    validateItemProfile(profile);
    if (profiles.has(profile.canonicalId)) {
      throw new TypeError(`Duplicate item profile in feature index: ${profile.canonicalId}`);
    }
    profiles.set(profile.canonicalId, profile);
    const built = buildPostings(profile, policy);
    skippedFeatureObservationCount += built.skipped;
    for (const [feature, posting] of built.postings) {
      const list = postings.get(feature) ?? [];
      list.push(posting);
      postings.set(feature, list);
    }
  }

  const orderedPostings = new Map<ItemFeatureKey, readonly IndexedFeaturePosting[]>();
  let postingCount = 0;
  for (const [feature, list] of [...postings.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    list.sort((a, b) => a.itemId.localeCompare(b.itemId));
    orderedPostings.set(feature, list);
    postingCount += list.length;
  }
  return {
    schemaVersion: 1,
    profiles,
    postings: orderedPostings,
    diagnostics: {
      inputProfileCount: input.profiles.length,
      indexedProfileCount: profiles.size,
      indexedFeatureCount: orderedPostings.size,
      postingCount,
      skippedFeatureObservationCount,
    },
  };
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
    const postings = input.index.postings.get(channel.feature) ?? [];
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
