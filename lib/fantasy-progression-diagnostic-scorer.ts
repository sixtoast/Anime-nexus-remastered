import type { RecommendationScoringPolicy } from "./recommendation-service.ts";
import type { RecommendationRankingEvidence } from "./recommendation-ranking-evidence.ts";

/**
 * Experimental, query-specific grouping prevents related growth signals from
 * being counted as independent votes. This is a diagnostic baseline, not a
 * calibrated production relevance model.
 */
const GROUPS = [
  { id: "setting", features: ["fantasy-setting"] },
  { id: "adventure", features: ["adventure-structure"] },
  { id: "growth", features: ["character-growth", "skill-progression"] },
  { id: "party", features: ["party-dynamics"] },
  { id: "humour", features: ["humour-prominence"] },
  { id: "tone", features: ["grimness-prominence"] },
] as const;

export interface FantasyProgressionDiagnosticGroup {
  readonly group: (typeof GROUPS)[number]["id"];
  readonly fit: number | null;
  readonly evidenceCoverage: number;
  readonly matchedFeatures: number;
  readonly expectedFeatures: number;
  readonly features: readonly {
    readonly feature: string;
    readonly fit: number | null;
    readonly candidateValue: number | null;
    readonly confidence: number | null;
    readonly coverage: number;
    readonly sourceRefs: readonly string[];
  }[];
}

export interface FantasyProgressionDiagnosticBreakdown {
  readonly policyVersion: "fantasy-progression-diagnostic-v1";
  readonly score: number;
  /** Mean evidence coverage across six equally weighted semantic groups. */
  readonly evidenceCoverage: number;
  readonly observedGroupFit: number | null;
  readonly groups: readonly FantasyProgressionDiagnosticGroup[];
  readonly unknownFeatures: readonly string[];
}

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

/**
 * Calculate an explainable score from explicit request intent only.
 * Unknown evidence is excluded from fit and lowers coverage; it is never
 * converted into a positive or negative feature observation.
 */
export function scoreFantasyProgressionDiagnostic(
  evidence: RecommendationRankingEvidence,
): FantasyProgressionDiagnosticBreakdown {
  const byFeature = new Map(evidence.explicitIntent.map(item => [item.feature, item]));
  const groups: FantasyProgressionDiagnosticGroup[] = GROUPS.map(group => {
    const features = group.features.map(feature => {
      const item = byFeature.get(feature);
      if (!item || item.fit === null || item.candidateConfidence === null) {
        return {
          feature,
          fit: null,
          candidateValue: null,
          confidence: null,
          coverage: 0,
          sourceRefs: [],
        };
      }
      assertUnit(item.fit, `${feature} fit`);
      assertUnit(item.candidateConfidence, `${feature} confidence`);
      assertUnit(item.candidateCoverage, `${feature} coverage`);
      return {
        feature,
        fit: item.fit,
        candidateValue: item.candidateValue ?? null,
        confidence: item.candidateConfidence,
        coverage: item.candidateCoverage,
        sourceRefs: item.sourceRefs,
      };
    });
    const expectedFeatures = group.features.length;
    const observed = features.filter(item => item.fit !== null && item.confidence !== null);
    const evidenceCoverage = features.reduce((sum, item) =>
      sum + (item.fit === null || item.confidence === null ? 0 : item.confidence * item.coverage),
    0) / expectedFeatures;
    const fitWeight = observed.reduce((sum, item) => sum + (item.confidence ?? 0) * item.coverage, 0);
    const fit = fitWeight > 0
      ? observed.reduce((sum, item) => sum + (item.fit ?? 0) * (item.confidence ?? 0) * item.coverage, 0) / fitWeight
      : null;
    return {
      group: group.id,
      fit,
      evidenceCoverage,
      matchedFeatures: observed.length,
      expectedFeatures,
      features,
    };
  });

  const observedGroups = groups.filter(group => group.fit !== null);
  const observedGroupFit = observedGroups.length > 0
    ? observedGroups.reduce((sum, group) => sum + (group.fit ?? 0), 0) / observedGroups.length
    : null;
  const evidenceCoverage = groups.reduce((sum, group) => sum + group.evidenceCoverage, 0) / groups.length;
  // Shrink sparse evidence towards an explicitly neutral diagnostic prior.
  const score = observedGroupFit === null
    ? 0.5
    : 0.5 + (observedGroupFit - 0.5) * evidenceCoverage;
  const expectedFeatures = GROUPS.flatMap(group => [...group.features]);
  const unknownFeatures = expectedFeatures.filter(feature => {
    const item = byFeature.get(feature);
    return !item || item.fit === null;
  });
  return {
    policyVersion: "fantasy-progression-diagnostic-v1",
    score,
    evidenceCoverage,
    observedGroupFit,
    groups,
    unknownFeatures,
  };
}

/** Adapter accepted by the shared recommendation service; intentionally offline-diagnostic-only. */
export const fantasyProgressionDiagnosticScoringPolicy: RecommendationScoringPolicy = {
  policyVersion: "fantasy-progression-diagnostic-v1",
  score: ({ evidence }) => scoreFantasyProgressionDiagnostic(evidence).score,
};
