import type { RecommendationRequest } from "./domain/recommendation.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import {
  hasRecommendationLearningConsent,
} from "./recommendation-event-ledger.ts";
import type { RecommendationFeedbackService } from "./recommendation-feedback-service.ts";
import type {
  PreferenceAggregationPolicy,
} from "./recommendation-preferences.ts";
import type { TasteClusterPolicy } from "./preference-clusters.ts";
import type { ProductionCatalogueRuntimeContext } from "./production-catalogue-runtime.ts";
import type {
  EligibilityMetadataFreshnessPolicy,
} from "./eligibility-metadata.ts";
import type { CandidateRetrievalPolicy } from "./recommendation-retrieval.ts";
import {
  recommendAnime,
  type RecommendationScoringPolicy,
  type RecommendationServiceResult,
} from "./recommendation-service.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";

export type ConsentedProductionRecommendationResult =
  | {
      readonly status: "consent-required";
      readonly ledgerRevision: number;
    }
  | {
      readonly status: "preference-snapshot-unavailable";
      readonly ledgerRevision: number;
    }
  | {
      readonly status: "discarded";
      readonly reason: "consent-withdrawn" | "ledger-revision-changed";
      readonly preferenceSnapshotRevision: number;
      readonly currentLedgerRevision: number;
    }
  | {
      readonly status: "ready";
      readonly catalogueSnapshotId: string;
      readonly preferenceSnapshotRevision: number;
      readonly asOf: string;
      readonly recommendation: RecommendationServiceResult;
    };

/**
 * Consent-aware composition boundary for the production catalogue context and
 * the pure recommendation service. It deliberately requires an injected scorer
 * and explicit policies; it does not provide a default ranking configuration.
 */
export async function runConsentedProductionRecommendation(input: {
  readonly catalogue: ProductionCatalogueRuntimeContext;
  readonly feedbackService: RecommendationFeedbackService;
  readonly request: RecommendationRequest;
  readonly now: string;
  readonly userState: RecommendationEligibilityUserState;
  readonly eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy;
  readonly scoringPolicy: RecommendationScoringPolicy;
  readonly listPolicy: RecommendationListOptimisationPolicy;
  readonly explanationPolicy: RecommendationExplanationPolicy;
  readonly retrievalPolicy?: CandidateRetrievalPolicy;
  readonly lexicalTerms?: readonly string[];
  readonly aggregationPolicy?: PreferenceAggregationPolicy;
  readonly clusterPolicy?: TasteClusterPolicy;
}): Promise<ConsentedProductionRecommendationResult> {
  if (!Number.isFinite(Date.parse(input.now)) ||
      new Date(input.now).toISOString() !== input.now) {
    throw new TypeError("Recommendation runtime now must be a canonical ISO timestamp");
  }
  if (input.catalogue.profileCount !== input.catalogue.index.size ||
      input.catalogue.profileCount !== input.catalogue.itemProfilesById.size ||
      input.catalogue.profileCount !== input.catalogue.eligibilityMetadataById.size ||
      input.catalogue.generationId.trim().length === 0) {
    throw new TypeError("Recommendation runtime catalogue context is inconsistent");
  }
  for (const [canonicalId, profile] of input.catalogue.itemProfilesById) {
    const eligibility = input.catalogue.eligibilityMetadataById.get(canonicalId);
    if (profile.canonicalId !== canonicalId ||
        input.catalogue.index.getProfile(canonicalId) !== profile ||
        !eligibility || eligibility.canonicalId !== canonicalId ||
        eligibility.catalogueSnapshotId !== input.catalogue.generationId) {
      throw new TypeError("Recommendation runtime profile and eligibility maps do not share one generation");
    }
  }

  const initialLedger = await input.feedbackService.snapshot();
  if (!hasRecommendationLearningConsent(initialLedger.ledger)) {
    return {
      status: "consent-required",
      ledgerRevision: initialLedger.revision,
    };
  }

  const preferenceSnapshot = await input.feedbackService.buildPreferenceSnapshot({
    asOf: input.now,
    itemProfiles: [...input.catalogue.itemProfilesById.values()],
    aggregationPolicy: input.aggregationPolicy,
    clusterPolicy: input.clusterPolicy,
  });
  if (!preferenceSnapshot) {
    const latest = await input.feedbackService.snapshot();
    return {
      status: hasRecommendationLearningConsent(latest.ledger)
        ? "preference-snapshot-unavailable"
        : "consent-required",
      ledgerRevision: latest.revision,
    };
  }
  if (!Number.isSafeInteger(preferenceSnapshot.snapshotRevision) ||
      preferenceSnapshot.snapshotRevision < 0 ||
      preferenceSnapshot.asOf !== input.now ||
      preferenceSnapshot.preferences.generatedAt !== input.now ||
      preferenceSnapshot.aggregates.generatedAt !== input.now) {
    throw new TypeError("Preference profile, aggregates and request must share one as-of timestamp");
  }

  const recommendation = recommendAnime({
    request: input.request,
    now: input.now,
    index: input.catalogue.index,
    preferences: preferenceSnapshot.preferences,
    aggregates: preferenceSnapshot.aggregates,
    lexicalTerms: input.lexicalTerms,
    retrievalPolicy: input.retrievalPolicy,
    eligibilityMetadataById: input.catalogue.eligibilityMetadataById,
    catalogueSnapshotId: input.catalogue.generationId,
    eligibilityFreshnessPolicy: input.eligibilityFreshnessPolicy,
    userState: input.userState,
    itemProfilesById: input.catalogue.itemProfilesById,
    scoringPolicy: input.scoringPolicy,
    listPolicy: input.listPolicy,
    explanationPolicy: input.explanationPolicy,
  });

  // Discard the result if consent was withdrawn or the source ledger changed
  // while the scorer was running. A stale preference projection is never returned.
  const latestLedger = await input.feedbackService.snapshot();
  if (!hasRecommendationLearningConsent(latestLedger.ledger)) {
    return {
      status: "discarded",
      reason: "consent-withdrawn",
      preferenceSnapshotRevision: preferenceSnapshot.snapshotRevision,
      currentLedgerRevision: latestLedger.revision,
    };
  }
  if (latestLedger.revision !== preferenceSnapshot.snapshotRevision) {
    return {
      status: "discarded",
      reason: "ledger-revision-changed",
      preferenceSnapshotRevision: preferenceSnapshot.snapshotRevision,
      currentLedgerRevision: latestLedger.revision,
    };
  }

  return {
    status: "ready",
    catalogueSnapshotId: input.catalogue.generationId,
    preferenceSnapshotRevision: preferenceSnapshot.snapshotRevision,
    asOf: preferenceSnapshot.asOf,
    recommendation,
  };
}
