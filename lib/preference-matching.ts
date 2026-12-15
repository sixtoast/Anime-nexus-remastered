import {
  validateItemProfile,
  validateUserPreferenceProfile,
  type ItemFeatureKey,
  type ItemProfile,
  type PreferenceCluster,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import type {
  AggregatedPreferenceProfile,
  PreferenceWindowAggregate,
} from "./recommendation-preferences.ts";
import {
  summariseFeatureEvidence,
  type FeatureObservationSummary,
} from "./feature-evidence-summary.ts";

export type { FeatureObservationSummary } from "./feature-evidence-summary.ts";

export interface FeatureMatchSummary {
  readonly feature: ItemFeatureKey;
  readonly direction: "prefer" | "avoid";
  readonly fit: number;
  readonly preferenceWeight: number;
  readonly candidateConfidence: number;
  readonly candidateCoverage: number;
  readonly disagreement: number;
  readonly candidateSourceRefs: readonly string[];
  readonly preferenceSourceEventIds: readonly string[];
}

export interface PreferenceMatch {
  /** Null means there was not enough comparable evidence to calculate a fit. */
  readonly fit: number | null;
  /** Fraction of the user's weighted preference dimensions covered by candidate evidence. */
  readonly evidenceCoverage: number;
  /** Mean confidence in the candidate-side feature interpretations. */
  readonly candidateEvidenceConfidence: number | null;
  /** Mean confidence in the preference evidence, not a calibrated probability. */
  readonly preferenceEvidenceConfidence: number | null;
  /** Mean disagreement between candidate observations of the same feature. */
  readonly sourceDisagreement: number | null;
  readonly matchedFeatureCount: number;
  readonly expectedFeatureCount: number;
  readonly features: readonly FeatureMatchSummary[];
}

export interface TasteClusterMatch extends PreferenceMatch {
  readonly clusterId: string;
  readonly clusterLabel: string;
  readonly supportingItemCount: number;
  readonly cohesion: number;
}

export interface PreferenceMatchingResult {
  readonly schemaVersion: 1;
  readonly candidateId: ItemProfile["canonicalId"];
  readonly clusters: readonly TasteClusterMatch[];
  readonly stable: PreferenceMatch;
  readonly recent: PreferenceMatch;
  readonly session: PreferenceMatch;
  readonly abstained: boolean;
  readonly diagnostics: {
    readonly candidateFeatureCount: number;
    readonly comparableCandidateFeatureCount: number;
    readonly clusterCount: number;
    readonly matchedClusterCount: number;
  };
}

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

/**
 * Shared weighted feature projection used by both matching and retrieval.
 * Heuristic synopsis/derived interpretations abstain; repeated source refs
 * are reduced to their newest observation and disagreement stays explicit.
 */
export function summariseCandidateFeatures(
  profile: ItemProfile,
): ReadonlyMap<ItemFeatureKey, FeatureObservationSummary> {
  return summariseFeatureEvidence({
    observations: profile.features,
    excludedSources: ["synopsis-rule", "derived-rule"],
  }).features;
}

function buildMatch(
  targets: readonly {
    feature: ItemFeatureKey;
    direction: "prefer" | "avoid";
    targetValue: number;
    preferenceWeight: number;
    preferenceConfidence: number;
    sourceEventIds?: readonly string[];
  }[],
  candidateFeatures: ReadonlyMap<ItemFeatureKey, FeatureObservationSummary>,
): PreferenceMatch {
  const expectedWeight = targets.reduce((sum, target) => sum + target.preferenceWeight, 0);
  const featureResults: FeatureMatchSummary[] = [];
  let coveredWeight = 0;
  let fitWeight = 0;
  let candidateConfidenceWeight = 0;
  let preferenceConfidenceWeight = 0;
  let disagreementWeight = 0;

  for (const target of targets) {
    const candidate = candidateFeatures.get(target.feature);
    if (!candidate) continue;
    assertUnit(target.targetValue, "Preference target value");
    assertUnit(target.preferenceWeight, "Preference weight");
    assertUnit(target.preferenceConfidence, "Preference confidence");
    const effectiveWeight = target.preferenceWeight * candidate.coverage;
    if (effectiveWeight <= 0) continue;
    const fit = 1 - Math.abs(candidate.value - target.targetValue);
    featureResults.push({
      feature: target.feature,
      direction: target.direction,
      fit,
      preferenceWeight: target.preferenceWeight,
      candidateConfidence: candidate.confidence,
      candidateCoverage: candidate.coverage,
      disagreement: candidate.disagreement,
      candidateSourceRefs: candidate.sourceRefs,
      preferenceSourceEventIds: target.sourceEventIds ?? [],
    });
    coveredWeight += effectiveWeight;
    fitWeight += fit * effectiveWeight;
    candidateConfidenceWeight += candidate.confidence * effectiveWeight;
    preferenceConfidenceWeight += target.preferenceConfidence * effectiveWeight;
    disagreementWeight += candidate.disagreement * effectiveWeight;
  }

  const matchedWeight = featureResults.reduce(
    (sum, feature) => sum + feature.preferenceWeight * feature.candidateCoverage,
    0,
  );
  return {
    fit: matchedWeight > 0 ? fitWeight / matchedWeight : null,
    evidenceCoverage: expectedWeight > 0 ? coveredWeight / expectedWeight : 0,
    candidateEvidenceConfidence: matchedWeight > 0
      ? candidateConfidenceWeight / matchedWeight
      : null,
    preferenceEvidenceConfidence: matchedWeight > 0
      ? preferenceConfidenceWeight / matchedWeight
      : null,
    sourceDisagreement: matchedWeight > 0
      ? disagreementWeight / matchedWeight
      : null,
    matchedFeatureCount: featureResults.length,
    expectedFeatureCount: targets.length,
    features: featureResults.sort((a, b) => a.feature.localeCompare(b.feature)),
  };
}

function clusterTargets(cluster: PreferenceCluster) {
  return cluster.features.map((feature) => ({
    feature: feature.feature,
    direction: feature.direction,
    targetValue: feature.direction === "prefer" ? feature.strength : 1 - feature.strength,
    preferenceWeight: feature.confidence,
    preferenceConfidence: feature.confidence,
    sourceEventIds: cluster.supportingEventIds ?? [],
  }));
}

function validateAggregateWindow(window: PreferenceWindowAggregate): void {
  if (!Number.isFinite(Date.parse(window.asOf))) throw new TypeError("Preference aggregate asOf must be a valid timestamp");
  if (!Number.isInteger(window.includedEvidenceCount) || window.includedEvidenceCount < 0 ||
      !Number.isInteger(window.ignoredNonDirectionalCount) || window.ignoredNonDirectionalCount < 0) {
    throw new RangeError("Preference aggregate counts must be non-negative integers");
  }
  const seen = new Set<ItemFeatureKey>();
  for (const feature of window.features) {
    if (seen.has(feature.feature)) throw new TypeError("Preference aggregate features must be unique per window");
    seen.add(feature.feature);
    if (feature.balance !== null && (!Number.isFinite(feature.balance) || feature.balance < -1 || feature.balance > 1)) {
      throw new RangeError("Preference balance must be between -1 and 1");
    }
    if (feature.meanEvidenceConfidence !== null) assertUnit(feature.meanEvidenceConfidence, "Preference evidence confidence");
    if (!Number.isInteger(feature.evidenceCount) || feature.evidenceCount < 0 ||
        !Number.isInteger(feature.distinctItemCount) || feature.distinctItemCount < 0 ||
        !Number.isFinite(feature.positiveSupport) || feature.positiveSupport < 0 ||
        !Number.isFinite(feature.negativeSupport) || feature.negativeSupport < 0) {
      throw new RangeError("Preference aggregate counts and support values must be non-negative");
    }
    if (feature.lastObservedAt !== null && !Number.isFinite(Date.parse(feature.lastObservedAt))) {
      throw new TypeError("Preference lastObservedAt must be a valid timestamp");
    }
    if (feature.sourceEventIds !== undefined) {
      if (!Array.isArray(feature.sourceEventIds) ||
          feature.sourceEventIds.some(id => typeof id !== "string" || !id.trim()) ||
          new Set(feature.sourceEventIds).size !== feature.sourceEventIds.length) {
        throw new TypeError("Preference sourceEventIds must be unique non-empty strings");
      }
    }
  }
}

function windowTargets(window: PreferenceWindowAggregate) {
  return window.features.flatMap((feature) => {
    if (feature.balance === null || feature.meanEvidenceConfidence === null) return [];
    const magnitude = Math.abs(feature.balance);
    if (magnitude <= 0) return [];
    return [{
      feature: feature.feature,
      direction: feature.balance > 0 ? ("prefer" as const) : ("avoid" as const),
      targetValue: feature.balance > 0 ? 1 : 0,
      preferenceWeight: magnitude * feature.meanEvidenceConfidence,
      preferenceConfidence: feature.meanEvidenceConfidence,
      sourceEventIds: feature.sourceEventIds ?? [],
    }];
  });
}

/**
 * Compare one candidate with each overlapping taste cluster and each time
 * horizon independently. This intentionally does not blend horizons or
 * clusters into a global rank score; that requires chronological calibration.
 */
export function matchCandidateToPreferences(input: {
  readonly candidate: ItemProfile;
  readonly preferences: UserPreferenceProfile;
  readonly aggregates: AggregatedPreferenceProfile;
}): PreferenceMatchingResult {
  if (input.preferences.schemaVersion !== 1 || input.aggregates.schemaVersion !== 1) {
    throw new TypeError("Unsupported preference profile schema version");
  }
  validateItemProfile(input.candidate);
  validateUserPreferenceProfile(input.preferences);
  for (const [name, window] of [
    ["stable", input.aggregates.stable],
    ["recent", input.aggregates.recent],
    ["session", input.aggregates.session],
  ] as const) {
    if (window.window !== name) throw new TypeError(`Expected ${name} preference aggregate window`);
    validateAggregateWindow(window);
  }
  const candidateFeatures = summariseCandidateFeatures(input.candidate);
  const clusters = input.preferences.clusters.map((cluster): TasteClusterMatch => ({
    clusterId: cluster.id,
    clusterLabel: cluster.label,
    supportingItemCount: cluster.supportingItemCount,
    cohesion: cluster.cohesion,
    ...buildMatch(clusterTargets(cluster), candidateFeatures),
  }));
  const stable = buildMatch(windowTargets(input.aggregates.stable), candidateFeatures);
  const recent = buildMatch(windowTargets(input.aggregates.recent), candidateFeatures);
  const session = buildMatch(windowTargets(input.aggregates.session), candidateFeatures);
  const matchedClusterCount = clusters.filter((cluster) => cluster.fit !== null).length;
  return {
    schemaVersion: 1,
    candidateId: input.candidate.canonicalId,
    clusters,
    stable,
    recent,
    session,
    abstained: matchedClusterCount === 0 &&
      stable.fit === null && recent.fit === null && session.fit === null,
    diagnostics: {
      candidateFeatureCount: input.candidate.features.length,
      comparableCandidateFeatureCount: candidateFeatures.size,
      clusterCount: clusters.length,
      matchedClusterCount,
    },
  };
}
