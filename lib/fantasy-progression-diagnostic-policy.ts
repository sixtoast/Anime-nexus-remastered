import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import { fantasyProgressionDiagnosticScoringPolicy } from "./fantasy-progression-diagnostic-scorer.ts";

const ONE_YEAR_MS = 365 * 86_400_000;

/**
 * Explicit, versioned policies for the offline diagnostic only.
 * These values are experimental and must not become production defaults.
 */
export const FANTASY_PROGRESSION_DIAGNOSTIC_LIST_POLICY: RecommendationListOptimisationPolicy = {
  policyVersion: "fantasy-progression-diagnostic-list-v1",
  maxItems: 30,
  maxPerFranchise: 2,
  diversityWeight: 0.12,
  minimumRelevance: 0,
  relationshipConfidenceThreshold: 0.7,
  minimumComparableFeatures: 2,
};

export const FANTASY_PROGRESSION_DIAGNOSTIC_EXPLANATION_POLICY: RecommendationExplanationPolicy = {
  policyVersion: "fantasy-progression-diagnostic-explanation-v1",
  minimumFit: 0.55,
  minimumCandidateConfidence: 0.35,
  minimumCandidateCoverage: 0.25,
  minimumPreferenceCoverage: 0,
  horizons: [],
  includeClusters: false,
  includeExplicitIntent: true,
  maxReasons: 8,
};

export const FANTASY_PROGRESSION_DIAGNOSTIC_FRESHNESS_POLICY: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "fantasy-progression-diagnostic-freshness-v1",
  maxAgeMsByField: {
    releaseStatus: ONE_YEAR_MS,
    format: ONE_YEAR_MS,
    episodes: ONE_YEAR_MS,
    episodeDurationMinutes: ONE_YEAR_MS,
    totalRuntimeMinutes: ONE_YEAR_MS,
    releaseYear: ONE_YEAR_MS,
    audioLanguages: ONE_YEAR_MS,
    hasDub: ONE_YEAR_MS,
    contentTags: ONE_YEAR_MS,
    availability: ONE_YEAR_MS,
  },
};

export const FANTASY_PROGRESSION_DIAGNOSTIC_SERVICE_CONFIGURATION = {
  scoringPolicy: fantasyProgressionDiagnosticScoringPolicy,
  listPolicy: FANTASY_PROGRESSION_DIAGNOSTIC_LIST_POLICY,
  explanationPolicy: FANTASY_PROGRESSION_DIAGNOSTIC_EXPLANATION_POLICY,
  eligibilityFreshnessPolicy: FANTASY_PROGRESSION_DIAGNOSTIC_FRESHNESS_POLICY,
};
