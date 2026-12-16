import type {
  ItemProfile,
  RecommendationFeatureTarget,
  RecommendationTask,
} from "./domain/recommendation.ts";
import {
  summariseCandidateFeatures,
  type PreferenceMatchingResult,
} from "./preference-matching.ts";

export interface ExplicitIntentFeatureEvidence {
  readonly feature: RecommendationFeatureTarget["feature"];
  readonly direction: RecommendationFeatureTarget["direction"];
  readonly importance: RecommendationFeatureTarget["importance"];
  /** Null means candidate evidence is absent; it is never converted to a neutral fit. */
  readonly fit: number | null;
  /** Raw observed feature intensity before direction-adjusted fit; null when unknown. */
  readonly candidateValue?: number | null;
  readonly candidateConfidence: number | null;
  readonly candidateCoverage: number;
  readonly disagreement: number | null;
  readonly sourceRefs: readonly string[];
}

export interface RecommendationRankingEvidence {
  readonly schemaVersion: 1;
  readonly task: RecommendationTask;
  readonly candidateId: ItemProfile["canonicalId"];
  readonly generatedAt: string;
  /** Independent preference horizons are preserved; no fixed blend is applied here. */
  readonly preference: Pick<
    PreferenceMatchingResult,
    "clusters" | "stable" | "recent" | "session" | "abstained"
  >;
  /** Current request intent is represented separately from durable taste. */
  readonly explicitIntent: readonly ExplicitIntentFeatureEvidence[];
  readonly diagnostics: {
    readonly explicitTargetCount: number;
    readonly matchedExplicitTargetCount: number;
    readonly unknownExplicitTargetCount: number;
    readonly candidateFeatureCount: number;
  };
}

/**
 * Assemble auditable ranking inputs without producing a final score or order.
 *
 * This boundary intentionally does not choose weights, blend time horizons,
 * turn missing evidence into a neutral value, or infer outcome probabilities.
 * Those decisions require human-labelled ranking evidence and calibration.
 */
export function buildRecommendationRankingEvidence(input: {
  readonly task: RecommendationTask;
  readonly candidate: ItemProfile;
  readonly preferenceMatch: PreferenceMatchingResult;
  readonly featureTargets?: readonly RecommendationFeatureTarget[];
  readonly generatedAt: string;
}): RecommendationRankingEvidence {
  if (!Number.isFinite(Date.parse(input.generatedAt)) ||
      new Date(input.generatedAt).toISOString() !== input.generatedAt) {
    throw new TypeError("Ranking evidence generatedAt must be a canonical ISO timestamp");
  }
  if (input.preferenceMatch.candidateId !== input.candidate.canonicalId) {
    throw new TypeError("Preference match candidate ID does not match ranking candidate");
  }

  const targets = input.featureTargets ?? [];
  const seenTargets = new Set<string>();
  for (const target of targets) {
    const key = `${target.feature}:${target.direction}`;
    if (seenTargets.has(key)) {
      throw new TypeError("Explicit intent targets must be unique by feature and direction");
    }
    seenTargets.add(key);
  }

  const candidateFeatures = summariseCandidateFeatures(input.candidate);
  const explicitIntent = targets.map((target): ExplicitIntentFeatureEvidence => {
    const observation = candidateFeatures.get(target.feature);
    if (!observation) {
      return {
        feature: target.feature,
        direction: target.direction,
        importance: target.importance,
        fit: null,
        candidateValue: null,
        candidateConfidence: null,
        candidateCoverage: 0,
        disagreement: null,
        sourceRefs: [],
      };
    }
    const desiredValue = target.direction === "prefer" ? 1 : 0;
    return {
      feature: target.feature,
      direction: target.direction,
      importance: target.importance,
      fit: 1 - Math.abs(observation.value - desiredValue),
      candidateValue: observation.value,
      candidateConfidence: observation.confidence,
      candidateCoverage: observation.coverage,
      disagreement: observation.disagreement,
      sourceRefs: observation.sourceRefs,
    };
  });

  const matchedExplicitTargetCount = explicitIntent.filter(item => item.fit !== null).length;
  return {
    schemaVersion: 1,
    task: input.task,
    candidateId: input.candidate.canonicalId,
    generatedAt: input.generatedAt,
    preference: {
      clusters: input.preferenceMatch.clusters,
      stable: input.preferenceMatch.stable,
      recent: input.preferenceMatch.recent,
      session: input.preferenceMatch.session,
      abstained: input.preferenceMatch.abstained,
    },
    explicitIntent,
    diagnostics: {
      explicitTargetCount: targets.length,
      matchedExplicitTargetCount,
      unknownExplicitTargetCount: targets.length - matchedExplicitTargetCount,
      candidateFeatureCount: candidateFeatures.size,
    },
  };
}
