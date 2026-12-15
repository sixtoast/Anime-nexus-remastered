import {
  validateUserPreferenceProfile,
  type PreferenceEvidence,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import {
  aggregatePreferenceEvidence,
  DEFAULT_PREFERENCE_AGGREGATION_POLICY,
  type AggregatedPreferenceProfile,
  type PreferenceAggregationPolicy,
} from "./recommendation-preferences.ts";
import {
  buildTasteClusters,
  DEFAULT_TASTE_CLUSTER_POLICY,
  type TasteClusterPolicy,
} from "./preference-clusters.ts";
import type { ItemProfile } from "./domain/recommendation.ts";

export interface UserPreferenceProjections {
  readonly preferences: UserPreferenceProfile;
  readonly aggregates: AggregatedPreferenceProfile;
}

/**
 * Build both preference projections from one evidence array and one as-of
 * instant. The aggregate is reused for dimension coverage, avoiding a second
 * pass over the same append-only event history.
 */
export function buildUserPreferenceProjections(input: {
  readonly evidence: readonly PreferenceEvidence[];
  readonly itemProfiles: readonly ItemProfile[];
  readonly asOf: string;
  readonly aggregationPolicy?: PreferenceAggregationPolicy;
  readonly clusterPolicy?: TasteClusterPolicy;
}): UserPreferenceProjections {
  const asOfMs = Date.parse(input.asOf);
  if (!Number.isFinite(asOfMs)) throw new TypeError("asOf must be a valid timestamp");
  const asOf = new Date(asOfMs).toISOString();
  const aggregationPolicy = input.aggregationPolicy ?? DEFAULT_PREFERENCE_AGGREGATION_POLICY;

  const validEvidence = input.evidence.filter(entry =>
    Date.parse(entry.occurredAt) <= asOfMs,
  );
  const recentEvidence = validEvidence.filter(entry =>
    asOfMs - Date.parse(entry.occurredAt) <= aggregationPolicy.recentWindowDays * 86_400_000,
  );
  const sessionEvidence = validEvidence.filter(entry =>
    asOfMs - Date.parse(entry.occurredAt) <= aggregationPolicy.sessionWindowHours * 3_600_000,
  );

  const aggregates = aggregatePreferenceEvidence({
    evidence: input.evidence,
    asOf,
    policy: aggregationPolicy,
  });
  const taste = buildTasteClusters({
    evidence: validEvidence,
    itemProfiles: input.itemProfiles,
    policy: input.clusterPolicy ?? DEFAULT_TASTE_CLUSTER_POLICY,
  });

  const preferences: UserPreferenceProfile = validateUserPreferenceProfile({
    schemaVersion: 1,
    stableEvidence: validEvidence,
    recentEvidence,
    sessionEvidence,
    clusters: taste.clusters,
    dimensionCoverage: aggregates.stable.features.map(feature => ({
      feature: feature.feature,
      evidenceCount: feature.evidenceCount,
      confidence: feature.meanEvidenceConfidence ?? 0,
      lastObservedAt: feature.lastObservedAt,
    })),
    generatedAt: asOf,
  });

  return { preferences, aggregates };
}

/** Backwards-compatible profile-only projection. */
export function buildUserPreferenceProfile(input: {
  readonly evidence: readonly PreferenceEvidence[];
  readonly itemProfiles: readonly ItemProfile[];
  readonly asOf: string;
  readonly aggregationPolicy?: PreferenceAggregationPolicy;
  readonly clusterPolicy?: TasteClusterPolicy;
}): UserPreferenceProfile {
  return buildUserPreferenceProjections(input).preferences;
}
