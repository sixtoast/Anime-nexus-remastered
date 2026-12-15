import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  validateRecommendationRequest,
  type ItemProfile,
  type RecommendationRequest,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import type { AggregatedPreferenceProfile } from "./recommendation-preferences.ts";
import type { LocalAnimeIndex } from "./local-anime-index.ts";
import type {
  EligibilityMetadataFreshnessPolicy,
  SourceAttributedEligibilityRecord,
} from "./eligibility-metadata.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import {
  retrieveAndFilterRecommendationCandidates,
  type RecommendationRetrievalEligibilityResult,
} from "./recommendation-retrieval-eligibility.ts";
import type { CandidateRetrievalPolicy } from "./recommendation-retrieval.ts";
import {
  matchCandidateToPreferences,
  type PreferenceMatchingResult,
} from "./preference-matching.ts";
import {
  buildRecommendationRankingEvidence,
  type RecommendationRankingEvidence,
} from "./recommendation-ranking-evidence.ts";
import {
  buildRecommendationExplanation,
  type RecommendationExplanation,
  type RecommendationExplanationPolicy,
} from "./recommendation-explanation.ts";
import {
  optimiseRecommendationList,
  type RecommendationListOptimisationPolicy,
  type RecommendationListOptimisationResult,
} from "./recommendation-list-optimiser.ts";

export interface RecommendationScoringPolicy {
  /** Immutable identifier for the caller-supplied, calibrated or experimental scorer. */
  readonly policyVersion: string;
  /**
   * Return a normalised relevance estimate in 0..1.
   * This callback must be deterministic for a fixed evidence snapshot.
   */
  readonly score: (input: {
    readonly candidate: ItemProfile;
    readonly evidence: RecommendationRankingEvidence;
  }) => number;
}

export interface RecommendationCandidateAssessment {
  readonly candidateId: CanonicalAnimeId;
  readonly retrievalOrder: number;
  /** Relevance-only rank before list-level diversity reordering; ties use canonical ID. */
  readonly preOptimisationRank: number;
  readonly relevanceScore: number;
  readonly preferenceMatch: PreferenceMatchingResult;
  readonly rankingEvidence: RecommendationRankingEvidence;
  readonly explanation: RecommendationExplanation;
}

export interface RecommendationServiceResult {
  readonly schemaVersion: 1;
  readonly request: RecommendationRequest;
  readonly scoringPolicyVersion: string;
  readonly retrievalEligibility: RecommendationRetrievalEligibilityResult;
  /** Assessments are in retrieval admission order, not an implicit ranking. */
  readonly assessments: readonly RecommendationCandidateAssessment[];
  readonly list: RecommendationListOptimisationResult;
  readonly diagnostics: {
    readonly retrievedCount: number;
    readonly eligibleCount: number;
    readonly excludedCount: number;
    readonly needsEvidenceCount: number;
    readonly scoredCount: number;
    readonly selectedCount: number;
    readonly unselectedEligibleCount: number;
  };
}

function assertCanonicalTimestamp(value: string, label: string): void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError(`${label} must be a canonical ISO timestamp`);
  }
}

function assertScoringPolicy(policy: RecommendationScoringPolicy): void {
  if (!policy.policyVersion.trim() || policy.policyVersion.length > 64) {
    throw new TypeError("Scoring policy requires a non-empty version of at most 64 characters");
  }
  if (typeof policy.score !== "function") {
    throw new TypeError("Scoring policy requires a score function");
  }
}

/**
 * The single versioned backend orchestration boundary.
 *
 * Retrieval, eligibility, preference matching, ranking evidence, scoring,
 * list optimisation and structured explanations are composed here. The
 * scorer and list/explanation policies are injected: this module does not
 * invent ranking weights or silently promote unknown eligibility facts.
 *
 * Only candidates that pass hard eligibility are scored. Candidates with
 * unresolved hard-constraint evidence remain visible in diagnostics but are
 * not passed to the scorer or list optimiser.
 */
export function recommendAnime(input: {
  readonly request: RecommendationRequest;
  readonly now: string;
  readonly index: LocalAnimeIndex;
  readonly preferences: UserPreferenceProfile;
  readonly aggregates: AggregatedPreferenceProfile;
  readonly lexicalTerms?: readonly string[];
  readonly retrievalPolicy?: CandidateRetrievalPolicy;
  readonly eligibilityMetadataById: ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord>;
  readonly catalogueSnapshotId: string;
  readonly eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy;
  readonly userState: RecommendationEligibilityUserState;
  readonly itemProfilesById: ReadonlyMap<CanonicalAnimeId, ItemProfile>;
  readonly scoringPolicy: RecommendationScoringPolicy;
  readonly listPolicy: RecommendationListOptimisationPolicy;
  readonly explanationPolicy: RecommendationExplanationPolicy;
}): RecommendationServiceResult {
  const request = validateRecommendationRequest(input.request);
  assertCanonicalTimestamp(input.now, "now");
  assertScoringPolicy(input.scoringPolicy);

  const retrievalEligibility = retrieveAndFilterRecommendationCandidates({
    index: input.index,
    request,
    preferences: input.preferences,
    aggregates: input.aggregates,
    lexicalTerms: input.lexicalTerms,
    retrievalPolicy: input.retrievalPolicy,
    eligibilityMetadataById: input.eligibilityMetadataById,
    catalogueSnapshotId: input.catalogueSnapshotId,
    freshnessPolicy: input.eligibilityFreshnessPolicy,
    userState: input.userState,
    now: input.now,
  });

  const assessments = retrievalEligibility.eligibleCandidates.map((retrieved) => {
    const candidate = input.itemProfilesById.get(retrieved.canonicalId);
    if (!candidate) {
      throw new TypeError(`Missing ItemProfile for eligible candidate ${retrieved.canonicalId}`);
    }
    if (candidate.canonicalId !== retrieved.canonicalId) {
      throw new TypeError("ItemProfile map key does not match its canonical candidate ID");
    }

    const preferenceMatch = matchCandidateToPreferences({
      candidate,
      preferences: input.preferences,
      aggregates: input.aggregates,
    });
    const rankingEvidence = buildRecommendationRankingEvidence({
      task: request.task,
      candidate,
      preferenceMatch,
      featureTargets: request.featureTargets,
      generatedAt: input.now,
    });
    const relevanceScore = input.scoringPolicy.score({
      candidate,
      evidence: rankingEvidence,
    });
    if (!Number.isFinite(relevanceScore) || relevanceScore < 0 || relevanceScore > 1) {
      throw new RangeError("Scoring policy must return a finite relevance estimate between 0 and 1");
    }
    const explanation = buildRecommendationExplanation({
      evidence: rankingEvidence,
      policy: input.explanationPolicy,
    });
    return {
      candidateId: candidate.canonicalId,
      retrievalOrder: retrieved.retrievalOrder,
      relevanceScore,
      preferenceMatch,
      rankingEvidence,
      explanation,
    };
  });

  const rankById = new Map([...assessments]
    .sort((left, right) => right.relevanceScore - left.relevanceScore ||
      left.candidateId.localeCompare(right.candidateId))
    .map((assessment, index) => [assessment.candidateId, index + 1] as const));
  const rankedAssessments = assessments.map(assessment => ({
    ...assessment,
    preOptimisationRank: rankById.get(assessment.candidateId)!,
  }));

  const profileById = new Map(rankedAssessments.map(assessment => [
    assessment.candidateId,
    input.itemProfilesById.get(assessment.candidateId)!,
  ]));
  const listPolicy = {
    ...input.listPolicy,
    maxItems: Math.min(request.limit, input.listPolicy.maxItems),
  };
  const list = optimiseRecommendationList({
    candidates: rankedAssessments.map(assessment => ({
      item: profileById.get(assessment.candidateId)!,
      relevanceScore: assessment.relevanceScore,
    })),
    policy: listPolicy,
  });

  return {
    schemaVersion: 1,
    request,
    scoringPolicyVersion: input.scoringPolicy.policyVersion,
    retrievalEligibility,
    assessments: rankedAssessments,
    list,
    diagnostics: {
      retrievedCount: retrievalEligibility.diagnostics.retrievedCandidateCount,
      eligibleCount: retrievalEligibility.diagnostics.eligibleCandidateCount,
      excludedCount: retrievalEligibility.diagnostics.excludedCandidateCount,
      needsEvidenceCount: retrievalEligibility.diagnostics.needsEvidenceCandidateCount,
      scoredCount: rankedAssessments.length,
      selectedCount: list.selected.length,
      unselectedEligibleCount: Math.max(0, rankedAssessments.length - list.selected.length),
    },
  };
}
