import type { ItemProfile, RecommendationFeatureTarget, UserPreferenceProfile } from "./domain/recommendation.ts";
import type { AggregatedPreferenceProfile } from "./recommendation-preferences.ts";
import {
  LocalAnimeIndex,
  type LocalAnimeIndexPolicy,
} from "./local-anime-index.ts";

export interface ItemFeatureIndexPolicy {
  readonly minimumConfidence: number;
  readonly minimumCoverage: number;
}

export const DEFAULT_ITEM_FEATURE_INDEX_POLICY: ItemFeatureIndexPolicy = {
  minimumConfidence: 0.55,
  minimumCoverage: 0.25,
};

/** Compatibility factory; the canonical postings live in LocalAnimeIndex. */
export function buildItemFeatureIndex(input: {
  readonly profiles: readonly ItemProfile[];
  readonly policy?: ItemFeatureIndexPolicy;
}): LocalAnimeIndex {
  const policy = input.policy ?? DEFAULT_ITEM_FEATURE_INDEX_POLICY;
  const localPolicy: LocalAnimeIndexPolicy = {
    minimumFeatureConfidence: policy.minimumConfidence,
    minimumFeatureCoverage: policy.minimumCoverage,
    minimumRelationshipConfidence: 0.7,
    eligibleFeatureSources: ["provider-tag", "structured-metadata", "human-annotation"],
  };
  return new LocalAnimeIndex(input.profiles, localPolicy);
}

export interface PreferenceFeatureRetrievalResult {
  readonly schemaVersion: 1;
  readonly candidates: ReturnType<LocalAnimeIndex["searchByPreferenceProfile"]>["hits"];
  readonly diagnostics: ReturnType<LocalAnimeIndex["searchByPreferenceProfile"]>["diagnostics"];
}

/** Delegate preference-aware retrieval to the single provider-neutral local index. */
export function retrieveByPreferenceFeatures(input: {
  readonly index: LocalAnimeIndex;
  readonly preferences: UserPreferenceProfile;
  readonly aggregates: AggregatedPreferenceProfile;
  readonly explicitTargets?: readonly RecommendationFeatureTarget[];
  readonly limit?: number;
}): PreferenceFeatureRetrievalResult {
  const result = input.index.searchByPreferenceProfile({
    preferences: input.preferences,
    aggregates: input.aggregates,
    explicitTargets: input.explicitTargets,
    limit: input.limit,
  });
  return {
    schemaVersion: 1,
    candidates: result.hits,
    diagnostics: result.diagnostics,
  };
}
