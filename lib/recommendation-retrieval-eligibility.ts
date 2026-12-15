import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { RecommendationRequest, UserPreferenceProfile } from "./domain/recommendation.ts";
import type { AggregatedPreferenceProfile } from "./recommendation-preferences.ts";
import {
  retrieveRecommendationCandidates,
  type CandidateRetrievalPolicy,
  type CandidateRetrievalResult,
  type RetrievedRecommendationCandidate,
} from "./recommendation-retrieval.ts";
import {
  filterRecommendationCandidates,
  type CandidateEligibilityDecision,
  type RecommendationEligibilityUserState,
} from "./recommendation-eligibility.ts";
import type { LocalAnimeIndex } from "./local-anime-index.ts";
import {
  hydrateCandidateEligibilityMetadata,
  type EligibilityMetadataFreshnessPolicy,
  type SourceAttributedEligibilityRecord,
} from "./eligibility-metadata.ts";

export interface CandidateEligibilityDisposition {
  readonly candidate: RetrievedRecommendationCandidate;
  readonly decision: CandidateEligibilityDecision;
}
export interface RecommendationRetrievalEligibilityResult {
  readonly schemaVersion: 1;
  /** Preserve raw retrieval evidence and diagnostics for audit and evaluation. */
  readonly retrieval: CandidateRetrievalResult;
  /** Only this collection may proceed to a future ranking/list-optimisation stage. */
  readonly eligibleCandidates: readonly RetrievedRecommendationCandidate[];
  readonly excludedCandidates: readonly CandidateEligibilityDisposition[];
  readonly needsEvidenceCandidates: readonly CandidateEligibilityDisposition[];
  readonly diagnostics: {
    readonly retrievedCandidateCount: number;
    readonly eligibleCandidateCount: number;
    readonly excludedCandidateCount: number;
    readonly needsEvidenceCandidateCount: number;
    readonly exclusionReasonCounts: Readonly<Record<string, number>>;
    readonly unknownEvidenceReasonCounts: Readonly<Record<string, number>>;
    readonly metadataHydration: ReturnType<typeof hydrateCandidateEligibilityMetadata>["diagnostics"];
  };
}

/**
 * Shared backend stage: multi-channel retrieval followed by hard eligibility.
 * It intentionally stops before relevance ranking and never blends retrieval scores.
 *
 * The catalogue repository supplies eligibility facts separately because the
 * current provider-neutral ItemProfile does not yet carry every eligibility
 * field (notably audio languages, dub and provider availability).
 */
export function retrieveAndFilterRecommendationCandidates(input: {
  readonly index: LocalAnimeIndex;
  readonly request: RecommendationRequest;
  readonly preferences?: UserPreferenceProfile;
  readonly aggregates?: AggregatedPreferenceProfile;
  readonly lexicalTerms?: readonly string[];
  readonly retrievalPolicy?: CandidateRetrievalPolicy;
  readonly eligibilityMetadataById: ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord>;
  readonly catalogueSnapshotId: string;
  readonly freshnessPolicy: EligibilityMetadataFreshnessPolicy;
  readonly userState: RecommendationEligibilityUserState;
  readonly now: string;
}): RecommendationRetrievalEligibilityResult {
  const retrieval = retrieveRecommendationCandidates({
    index: input.index,
    request: input.request,
    preferences: input.preferences,
    aggregates: input.aggregates,
    lexicalTerms: input.lexicalTerms,
    policy: input.retrievalPolicy,
  });
  const candidateById = new Map(retrieval.candidates.map(candidate => [candidate.canonicalId, candidate]));
  const hydration = hydrateCandidateEligibilityMetadata({
    candidateIds: retrieval.candidates.map(candidate => candidate.canonicalId),
    recordsById: input.eligibilityMetadataById,
    catalogueSnapshotId: input.catalogueSnapshotId,
    freshnessPolicy: input.freshnessPolicy,
    now: input.now,
  });
  const eligibility = filterRecommendationCandidates({
    request: input.request,
    candidates: retrieval.candidates.map(candidate => ({
      canonicalId: candidate.canonicalId,
      facts: hydration.factsById.get(candidate.canonicalId)!,
    })),
    userState: input.userState,
    now: input.now,
  });
  const excludedCandidates = eligibility.excluded.map(decision => ({
    candidate: candidateById.get(decision.canonicalId)!,
    decision,
  }));
  const needsEvidenceCandidates = eligibility.needsEvidence.map(decision => ({
    candidate: candidateById.get(decision.canonicalId)!,
    decision,
  }));
  const exclusionReasonCounts: Record<string, number> = {};
  for (const { decision } of excludedCandidates) {
    for (const reason of decision.reasons) exclusionReasonCounts[reason] = (exclusionReasonCounts[reason] ?? 0) + 1;
  }
  const unknownEvidenceReasonCounts: Record<string, number> = {};
  for (const { decision } of needsEvidenceCandidates) {
    for (const reason of decision.reasons) unknownEvidenceReasonCounts[reason] = (unknownEvidenceReasonCounts[reason] ?? 0) + 1;
  }
  return {
    schemaVersion: 1,
    retrieval,
    eligibleCandidates: eligibility.eligible.map(candidate => candidateById.get(candidate.canonicalId)!),
    excludedCandidates,
    needsEvidenceCandidates,
    diagnostics: {
      retrievedCandidateCount: retrieval.candidates.length,
      eligibleCandidateCount: eligibility.eligible.length,
      excludedCandidateCount: excludedCandidates.length,
      needsEvidenceCandidateCount: needsEvidenceCandidates.length,
      exclusionReasonCounts: Object.fromEntries(Object.entries(exclusionReasonCounts).sort(([a],[b])=>a.localeCompare(b))),
      unknownEvidenceReasonCounts: Object.fromEntries(Object.entries(unknownEvidenceReasonCounts).sort(([a],[b])=>a.localeCompare(b))),
      metadataHydration: hydration.diagnostics,
    },
  };
}
