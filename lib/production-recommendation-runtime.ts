import type { RecommendationRequest, UserPreferenceProfile } from "./domain/recommendation.ts";
import {
  aggregatePreferenceEvidence,
  type AggregatedPreferenceProfile,
  type PreferenceAggregationPolicy,
} from "./recommendation-preferences.ts";
import type { TasteClusterPolicy } from "./preference-clusters.ts";
import type { LocalAnimeIndexPolicy } from "./local-anime-index.ts";
import type { ProductionCatalogueSnapshot } from "./production-catalogue-snapshot.ts";
import { createProductionCatalogueRuntimeContext } from "./production-catalogue-runtime.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { CandidateRetrievalPolicy } from "./recommendation-retrieval.ts";
import { buildUserPreferenceProfile } from "./user-preference-profile.ts";
import type { RecommendationFeedbackService } from "./recommendation-feedback-service.ts";
import { hasRecommendationLearningConsent } from "./recommendation-event-ledger.ts";
import {
  recommendAnime,
  type RecommendationScoringPolicy,
  type RecommendationServiceResult,
} from "./recommendation-service.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";

export interface ProductionRecommendationRuntimeDiagnostics {
  readonly catalogueGenerationId: string;
  readonly identityRevision: number;
  readonly indexedProfileCount: number;
  readonly eligibilityMetadataRecordCount: number;
  readonly missingEligibilityMetadataCount: number;
  readonly preferenceSnapshotRevision: number | null;
  readonly hasConsentedPreferenceSnapshot: boolean;
  readonly preferenceEvidenceUsedCount: number;
}

export type ProductionRecommendationRuntimeResult =
  | {
      readonly status: "ready";
      readonly recommendation: RecommendationServiceResult;
      readonly runtime: ProductionRecommendationRuntimeDiagnostics;
    }
  | {
      readonly status: "discarded";
      readonly reason: "consent-withdrawn" | "ledger-revision-changed";
      readonly preferenceSnapshotRevision: number;
      readonly currentLedgerRevision: number;
      readonly runtime: ProductionRecommendationRuntimeDiagnostics;
    };

/**
 * Compose the canonical catalogue runtime context and one revision-verified
 * consented preference snapshot into the single recommendation service.
 *
 * A null preference snapshot (no consent, withdrawal or unverifiable concurrent
 * mutation) becomes an empty cold-start profile. The injected scorer is not
 * calibrated by this adapter.
 */
export async function runProductionRecommendation(input: {
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly request: RecommendationRequest;
  readonly now: string;
  readonly feedbackService: Pick<RecommendationFeedbackService, "buildPreferenceSnapshot" | "snapshot">;
  readonly userState: RecommendationEligibilityUserState;
  readonly eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy;
  readonly scoringPolicy: RecommendationScoringPolicy;
  readonly listPolicy: RecommendationListOptimisationPolicy;
  readonly explanationPolicy: RecommendationExplanationPolicy;
  readonly retrievalPolicy?: CandidateRetrievalPolicy;
  readonly lexicalTerms?: readonly string[];
  readonly indexPolicy?: LocalAnimeIndexPolicy;
  readonly aggregationPolicy?: PreferenceAggregationPolicy;
  readonly clusterPolicy?: TasteClusterPolicy;
}): Promise<ProductionRecommendationRuntimeResult> {
  if (!Number.isFinite(Date.parse(input.now)) ||
      new Date(input.now).toISOString() !== input.now) {
    throw new TypeError("Production recommendation now must be a canonical ISO timestamp");
  }
  if (!input.feedbackService ||
      typeof input.feedbackService.buildPreferenceSnapshot !== "function") {
    throw new TypeError("Production recommendation requires a coherent preference snapshot service");
  }

  // Reuse the single catalogue runtime boundary: index, profile map and
  // eligibility map are all validated and materialised from the same hash.
  const catalogueRuntime = createProductionCatalogueRuntimeContext(
    input.snapshot,
    input.indexPolicy,
  );

  const preferenceSnapshot = await input.feedbackService.buildPreferenceSnapshot({
    asOf: input.now,
    itemProfiles: input.snapshot.profiles,
    aggregationPolicy: input.aggregationPolicy,
    clusterPolicy: input.clusterPolicy,
  });

  let preferences: UserPreferenceProfile;
  let aggregates: AggregatedPreferenceProfile;
  if (preferenceSnapshot) {
    if (!Number.isSafeInteger(preferenceSnapshot.snapshotRevision) ||
        preferenceSnapshot.snapshotRevision < 0 ||
        preferenceSnapshot.asOf !== input.now ||
        preferenceSnapshot.preferences.generatedAt !== input.now ||
        preferenceSnapshot.aggregates.generatedAt !== input.now) {
      throw new TypeError("Preference snapshot revision or timestamp is invalid for this recommendation request");
    }
    preferences = preferenceSnapshot.preferences;
    aggregates = preferenceSnapshot.aggregates;
  } else {
    preferences = buildUserPreferenceProfile({
      evidence: [],
      itemProfiles: input.snapshot.profiles,
      asOf: input.now,
      aggregationPolicy: input.aggregationPolicy,
      clusterPolicy: input.clusterPolicy,
    });
    aggregates = aggregatePreferenceEvidence({
      evidence: [],
      asOf: input.now,
      policy: input.aggregationPolicy,
    });
  }

  const recommendation = recommendAnime({
    request: input.request,
    now: input.now,
    index: catalogueRuntime.index,
    preferences,
    aggregates,
    lexicalTerms: input.lexicalTerms,
    retrievalPolicy: input.retrievalPolicy,
    eligibilityMetadataById: catalogueRuntime.eligibilityMetadataById,
    catalogueSnapshotId: catalogueRuntime.generationId,
    eligibilityFreshnessPolicy: input.eligibilityFreshnessPolicy,
    userState: input.userState,
    itemProfilesById: catalogueRuntime.itemProfilesById,
    scoringPolicy: input.scoringPolicy,
    listPolicy: input.listPolicy,
    explanationPolicy: input.explanationPolicy,
  });

  const runtime: ProductionRecommendationRuntimeDiagnostics = {
    catalogueGenerationId: catalogueRuntime.generationId,
    identityRevision: catalogueRuntime.identityRevision,
    indexedProfileCount: catalogueRuntime.profileCount,
    eligibilityMetadataRecordCount: catalogueRuntime.eligibilityMetadataById.size,
    missingEligibilityMetadataCount: Math.max(
      0,
      catalogueRuntime.profileCount - catalogueRuntime.eligibilityMetadataById.size,
    ),
    preferenceSnapshotRevision: preferenceSnapshot?.snapshotRevision ?? null,
    hasConsentedPreferenceSnapshot: preferenceSnapshot !== null,
    preferenceEvidenceUsedCount: preferences.stableEvidence.length,
  };

  // Cold-start recommendations use no preference evidence and remain available
  // without learning consent. Only a result that used a consented snapshot
  // requires a post-score ledger revalidation.
  if (preferenceSnapshot) {
    const latestLedger = await input.feedbackService.snapshot();
    if (!hasRecommendationLearningConsent(latestLedger.ledger)) {
      return {
        status: "discarded",
        reason: "consent-withdrawn",
        preferenceSnapshotRevision: preferenceSnapshot.snapshotRevision,
        currentLedgerRevision: latestLedger.revision,
        runtime,
      };
    }
    if (latestLedger.revision !== preferenceSnapshot.snapshotRevision) {
      return {
        status: "discarded",
        reason: "ledger-revision-changed",
        preferenceSnapshotRevision: preferenceSnapshot.snapshotRevision,
        currentLedgerRevision: latestLedger.revision,
        runtime,
      };
    }
  }

  return { status: "ready", recommendation, runtime };
}
