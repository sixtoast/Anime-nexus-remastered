import {
  validateUserPreferenceProfile,
  type PreferenceEvidence,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import {
  aggregatePreferenceEvidence,
  DEFAULT_PREFERENCE_AGGREGATION_POLICY,
  type PreferenceAggregationPolicy,
} from "./recommendation-preferences.ts";
import {
  buildTasteClusters,
  DEFAULT_TASTE_CLUSTER_POLICY,
  type TasteClusterPolicy,
} from "./preference-clusters.ts";
import type { ItemProfile } from "./domain/recommendation.ts";

/**
 * Assemble the canonical, versioned preference snapshot from append-only
 * evidence. This is a projection, not a second source of truth.
 */
export function buildUserPreferenceProfile(input: {
  readonly evidence: readonly PreferenceEvidence[];
  readonly itemProfiles: readonly ItemProfile[];
  readonly asOf: string;
  readonly aggregationPolicy?: PreferenceAggregationPolicy;
  readonly clusterPolicy?: TasteClusterPolicy;
}): UserPreferenceProfile {
  const asOfMs = Date.parse(input.asOf);
  if (!Number.isFinite(asOfMs)) throw new TypeError("asOf must be a valid timestamp");
  const asOf = new Date(asOfMs).toISOString();
  const aggregationPolicy = input.aggregationPolicy ?? DEFAULT_PREFERENCE_AGGREGATION_POLICY;

  const validEvidence = input.evidence.filter((entry) =>
    Date.parse(entry.occurredAt) <= asOfMs,
  );
  const recentEvidence = validEvidence.filter((entry) =>
    asOfMs - Date.parse(entry.occurredAt) <= aggregationPolicy.recentWindowDays * 86_400_000,
  );
  const sessionEvidence = validEvidence.filter((entry) =>
    asOfMs - Date.parse(entry.occurredAt) <= aggregationPolicy.sessionWindowHours * 3_600_000,
  );

  const aggregate = aggregatePreferenceEvidence({
    evidence: input.evidence,
    asOf,
    policy: aggregationPolicy,
  });
  const taste = buildTasteClusters({
    evidence: validEvidence,
    itemProfiles: input.itemProfiles,
    policy: input.clusterPolicy ?? DEFAULT_TASTE_CLUSTER_POLICY,
  });

  const profile: UserPreferenceProfile = {
    schemaVersion: 1,
    stableEvidence: validEvidence,
    recentEvidence,
    sessionEvidence,
    clusters: taste.clusters,
    dimensionCoverage: aggregate.stable.features.map((feature) => ({
      feature: feature.feature,
      evidenceCount: feature.evidenceCount,
      confidence: feature.meanEvidenceConfidence ?? 0,
      lastObservedAt: feature.lastObservedAt,
    })),
    generatedAt: asOf,
  };
  return validateUserPreferenceProfile(profile);
}
