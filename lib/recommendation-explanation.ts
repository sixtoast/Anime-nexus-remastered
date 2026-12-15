import type { ItemFeatureKey } from "./domain/recommendation.ts";
import type {
  ExplicitIntentFeatureEvidence,
  RecommendationRankingEvidence,
} from "./recommendation-ranking-evidence.ts";
import type { FeatureMatchSummary, TasteClusterMatch } from "./preference-matching.ts";

export type RecommendationExplanationHorizon = "stable" | "recent" | "session";

export interface RecommendationExplanationPolicy {
  readonly policyVersion: string;
  readonly minimumFit: number;
  readonly minimumCandidateConfidence: number;
  readonly minimumCandidateCoverage: number;
  readonly minimumPreferenceCoverage: number;
  readonly horizons: readonly RecommendationExplanationHorizon[];
  readonly includeClusters: boolean;
  readonly includeExplicitIntent: boolean;
  readonly maxReasons: number;
}

export interface RecommendationExplanationReason {
  readonly code: "explicit-intent-fit" | "preference-feature-fit" | "taste-cluster-fit";
  readonly feature: ItemFeatureKey;
  readonly direction: "prefer" | "avoid";
  readonly fit: number;
  readonly horizon: RecommendationExplanationHorizon | "request";
  readonly importance: "strong" | "normal" | null;
  readonly preferenceWeight: number | null;
  readonly candidateConfidence: number;
  readonly candidateCoverage: number;
  readonly preferenceConfidence: number | null;
  readonly disagreement: number | null;
  readonly clusterId: string | null;
  readonly clusterLabel: string | null;
  readonly supportingItemCount: number | null;
  readonly candidateSourceRefs: readonly string[];
  readonly preferenceSourceEventIds: readonly string[];
}

export interface RecommendationExplanationUnknown {
  readonly code: "explicit-intent-unknown";
  readonly feature: ItemFeatureKey;
  readonly direction: "prefer" | "avoid";
  readonly importance: "strong" | "normal";
  readonly reason: "candidate-evidence-missing";
}

export interface RecommendationExplanation {
  readonly schemaVersion: 1;
  readonly policyVersion: string;
  readonly candidateId: RecommendationRankingEvidence["candidateId"];
  readonly task: RecommendationRankingEvidence["task"];
  readonly generatedAt: string;
  readonly reasons: readonly RecommendationExplanationReason[];
  readonly unknowns: readonly RecommendationExplanationUnknown[];
  readonly caveats: readonly (
    | "preference-match-abstained"
    | "stable-preference-coverage-low"
    | "explicit-intent-evidence-unknown"
    | "no-supported-reasons"
  )[];
  readonly diagnostics: {
    readonly consideredReasonCount: number;
    readonly returnedReasonCount: number;
    readonly truncatedReasonCount: number;
  };
}

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

function validatePolicy(policy: RecommendationExplanationPolicy): void {
  if (!policy.policyVersion.trim() || policy.policyVersion.length > 64) {
    throw new TypeError("policyVersion must be a non-empty string of at most 64 characters");
  }
  assertUnit(policy.minimumFit, "minimumFit");
  assertUnit(policy.minimumCandidateConfidence, "minimumCandidateConfidence");
  assertUnit(policy.minimumCandidateCoverage, "minimumCandidateCoverage");
  assertUnit(policy.minimumPreferenceCoverage, "minimumPreferenceCoverage");
  if (!Number.isSafeInteger(policy.maxReasons) || policy.maxReasons < 1) {
    throw new RangeError("maxReasons must be a positive safe integer");
  }
  const allowed = new Set<RecommendationExplanationHorizon>(["stable", "recent", "session"]);
  if (!Array.isArray(policy.horizons) ||
      policy.horizons.some(horizon => !allowed.has(horizon)) ||
      new Set(policy.horizons).size !== policy.horizons.length) {
    throw new TypeError("horizons must contain unique supported preference windows");
  }
}

function fromExplicitIntent(
  evidence: ExplicitIntentFeatureEvidence,
): RecommendationExplanationReason | null {
  if (evidence.fit === null || evidence.candidateConfidence === null) return null;
  return {
    code: "explicit-intent-fit",
    feature: evidence.feature,
    direction: evidence.direction,
    fit: evidence.fit,
    horizon: "request",
    importance: evidence.importance,
    preferenceWeight: null,
    candidateConfidence: evidence.candidateConfidence,
    candidateCoverage: evidence.candidateCoverage,
    preferenceConfidence: null,
    disagreement: evidence.disagreement,
    clusterId: null,
    clusterLabel: null,
    supportingItemCount: null,
    candidateSourceRefs: evidence.sourceRefs,
    preferenceSourceEventIds: [],
  };
}

function fromPreferenceFeature(
  feature: FeatureMatchSummary,
  horizon: RecommendationExplanationHorizon,
  preferenceConfidence: number | null,
): RecommendationExplanationReason {
  return {
    code: "preference-feature-fit",
    feature: feature.feature,
    direction: feature.direction,
    fit: feature.fit,
    horizon,
    importance: null,
    preferenceWeight: feature.preferenceWeight,
    candidateConfidence: feature.candidateConfidence,
    candidateCoverage: feature.candidateCoverage,
    preferenceConfidence,
    disagreement: feature.disagreement,
    clusterId: null,
    clusterLabel: null,
    supportingItemCount: null,
    candidateSourceRefs: feature.candidateSourceRefs,
    preferenceSourceEventIds: feature.preferenceSourceEventIds,
  };
}

function fromClusterFeature(
  cluster: TasteClusterMatch,
  feature: FeatureMatchSummary,
): RecommendationExplanationReason {
  return {
    code: "taste-cluster-fit",
    feature: feature.feature,
    direction: feature.direction,
    fit: feature.fit,
    horizon: "stable",
    importance: null,
    preferenceWeight: feature.preferenceWeight,
    candidateConfidence: feature.candidateConfidence,
    candidateCoverage: feature.candidateCoverage,
    preferenceConfidence: cluster.preferenceEvidenceConfidence,
    disagreement: feature.disagreement,
    clusterId: cluster.clusterId,
    clusterLabel: cluster.clusterLabel,
    supportingItemCount: cluster.supportingItemCount,
    candidateSourceRefs: feature.candidateSourceRefs,
    preferenceSourceEventIds: feature.preferenceSourceEventIds,
  };
}

function reasonOrder(
  left: RecommendationExplanationReason,
  right: RecommendationExplanationReason,
): number {
  const priority = (reason: RecommendationExplanationReason): number =>
    reason.horizon === "request" ? 0 :
      reason.code === "taste-cluster-fit" ? 1 :
        reason.horizon === "stable" ? 2 :
          reason.horizon === "recent" ? 3 : 4;
  return priority(left) - priority(right) ||
    right.fit - left.fit ||
    (right.preferenceWeight ?? 0) - (left.preferenceWeight ?? 0) ||
    left.feature.localeCompare(right.feature) ||
    (left.clusterId ?? "").localeCompare(right.clusterId ?? "");
}

/**
 * Build structured, evidence-backed explanation reasons. This deliberately
 * emits no free-form claims and never treats unknown candidate evidence as fit.
 */
export function buildRecommendationExplanation(input: {
  readonly evidence: RecommendationRankingEvidence;
  readonly policy: RecommendationExplanationPolicy;
}): RecommendationExplanation {
  validatePolicy(input.policy);
  const { evidence, policy } = input;
  const unknowns: RecommendationExplanationUnknown[] = (policy.includeExplicitIntent ? evidence.explicitIntent : [])
    .filter(item => item.fit === null)
    .map(item => ({
      code: "explicit-intent-unknown",
      feature: item.feature,
      direction: item.direction,
      importance: item.importance,
      reason: "candidate-evidence-missing",
    }));

  const candidates: RecommendationExplanationReason[] = [];
  if (policy.includeExplicitIntent) {
    for (const item of evidence.explicitIntent) {
      const reason = fromExplicitIntent(item);
      if (reason) candidates.push(reason);
    }
  }

  const windows: readonly RecommendationExplanationHorizon[] = policy.horizons;
  for (const horizon of windows) {
    const match = evidence.preference[horizon];
    for (const feature of match.features) {
      candidates.push(fromPreferenceFeature(feature, horizon, match.preferenceEvidenceConfidence));
    }
  }

  if (policy.includeClusters) {
    for (const cluster of evidence.preference.clusters) {
      for (const feature of cluster.features) {
        candidates.push(fromClusterFeature(cluster, feature));
      }
    }
  }

  const eligible = candidates.filter(reason =>
    reason.fit >= policy.minimumFit &&
    reason.candidateConfidence >= policy.minimumCandidateConfidence &&
    reason.candidateCoverage >= policy.minimumCandidateCoverage,
  ).sort(reasonOrder);

  const reasons = eligible.slice(0, policy.maxReasons);
  const caveats: RecommendationExplanation["caveats"][number][] = [];
  if (evidence.preference.abstained) caveats.push("preference-match-abstained");
  if (evidence.preference.stable.evidenceCoverage < policy.minimumPreferenceCoverage) {
    caveats.push("stable-preference-coverage-low");
  }
  if (unknowns.length > 0) caveats.push("explicit-intent-evidence-unknown");
  if (reasons.length === 0) caveats.push("no-supported-reasons");

  return {
    schemaVersion: 1,
    policyVersion: policy.policyVersion,
    candidateId: evidence.candidateId,
    task: evidence.task,
    generatedAt: evidence.generatedAt,
    reasons,
    unknowns,
    caveats,
    diagnostics: {
      consideredReasonCount: candidates.length,
      returnedReasonCount: reasons.length,
      truncatedReasonCount: Math.max(0, eligible.length - reasons.length),
    },
  };
}
