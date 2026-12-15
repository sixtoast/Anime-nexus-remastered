import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { RecommendationRequest, PreferenceEvidence } from "./domain/recommendation.ts";
import type { ProductionCatalogueRuntimeContext } from "./production-catalogue-runtime.ts";
import {
  recommendAnime,
  type RecommendationScoringPolicy,
  type RecommendationServiceResult,
} from "./recommendation-service.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { CandidateRetrievalPolicy } from "./recommendation-retrieval.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";
import type { RecommendationFeedbackService, ConsentedPreferenceSnapshot } from "./recommendation-feedback-service.ts";
import {
  aggregatePreferenceEvidence,
  type PreferenceAggregationPolicy,
} from "./recommendation-preferences.ts";
import { buildUserPreferenceProfile } from "./user-preference-profile.ts";
import type { TasteClusterPolicy } from "./preference-clusters.ts";

export interface ProductionRecommendationResult {
  readonly schemaVersion: 1;
  readonly catalogueSnapshotId: string;
  readonly identityRevision: number;
  readonly preferenceSnapshotRevision: number | null;
  readonly personalisation: "consented" | "content-only";
  readonly recommendation: RecommendationServiceResult;
}

export interface ProductionRecommendationInput {
  readonly catalogue: ProductionCatalogueRuntimeContext;
  readonly feedbackService: Pick<RecommendationFeedbackService, "buildPreferenceSnapshot">;
  readonly request: RecommendationRequest;
  readonly now: string;
  readonly userState: RecommendationEligibilityUserState;
  readonly eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy;
  readonly scoringPolicy: RecommendationScoringPolicy;
  readonly listPolicy: RecommendationListOptimisationPolicy;
  readonly explanationPolicy: RecommendationExplanationPolicy;
  readonly retrievalPolicy?: CandidateRetrievalPolicy;
  readonly lexicalTerms?: readonly string[];
  readonly preferenceAggregationPolicy?: PreferenceAggregationPolicy;
  readonly tasteClusterPolicy?: TasteClusterPolicy;
}

function assertRuntimeContext(catalogue: ProductionCatalogueRuntimeContext): void {
  if (!catalogue.generationId.trim() ||
      !Number.isSafeInteger(catalogue.identityRevision) || catalogue.identityRevision < 0 ||
      !Number.isSafeInteger(catalogue.profileCount) || catalogue.profileCount < 1 ||
      catalogue.index.size !== catalogue.profileCount ||
      catalogue.itemProfilesById.size !== catalogue.profileCount ||
      catalogue.eligibilityMetadataById.size !== catalogue.profileCount) {
    throw new TypeError("Production catalogue runtime context counts or revision do not reconcile");
  }
  for (const [id, profile] of catalogue.itemProfilesById) {
    const metadata = catalogue.eligibilityMetadataById.get(id);
    if (!metadata || profile.canonicalId !== id || metadata.canonicalId !== id ||
        metadata.catalogueSnapshotId !== catalogue.generationId) {
      throw new TypeError("Production catalogue runtime maps do not share one exact generation and canonical identity set");
    }
  }
}

function assertPreferenceSnapshot(
  snapshot: ConsentedPreferenceSnapshot,
  now: string,
): void {
  if (!Number.isSafeInteger(snapshot.snapshotRevision) || snapshot.snapshotRevision < 0 ||
      snapshot.asOf !== now ||
      snapshot.preferences.generatedAt !== now ||
      snapshot.aggregates.generatedAt !== now) {
    throw new TypeError("Consented preference snapshot revision and timestamps must match the request");
  }
}

/**
 * The production request boundary: binds one immutable catalogue generation,
 * one consent-verified preference projection and explicit ranking policies to
 * the existing unified recommendation service.
 */
export async function recommendFromProductionCatalogue(
  input: ProductionRecommendationInput,
): Promise<ProductionRecommendationResult> {
  assertRuntimeContext(input.catalogue);
  const itemProfiles = [...input.catalogue.itemProfilesById.values()];
  const preferenceSnapshot = await input.feedbackService.buildPreferenceSnapshot({
    asOf: input.now,
    itemProfiles,
    aggregationPolicy: input.preferenceAggregationPolicy,
    clusterPolicy: input.tasteClusterPolicy,
  });

  let preferences: ConsentedPreferenceSnapshot["preferences"];
  let aggregates: ConsentedPreferenceSnapshot["aggregates"];
  let preferenceSnapshotRevision: number | null = null;
  let personalisation: ProductionRecommendationResult["personalisation"];

  if (preferenceSnapshot) {
    assertPreferenceSnapshot(preferenceSnapshot, input.now);
    preferences = preferenceSnapshot.preferences;
    aggregates = preferenceSnapshot.aggregates;
    preferenceSnapshotRevision = preferenceSnapshot.snapshotRevision;
    personalisation = "consented";
  } else {
    // Consent is absent or the ledger could not be verified under concurrent
    // mutation. Never reuse cached/stale personal evidence for this request.
    const emptyEvidence: readonly PreferenceEvidence[] = [];
    preferences = buildUserPreferenceProfile({
      evidence: emptyEvidence,
      itemProfiles,
      asOf: input.now,
      aggregationPolicy: input.preferenceAggregationPolicy,
      clusterPolicy: input.tasteClusterPolicy,
    });
    aggregates = aggregatePreferenceEvidence({
      evidence: emptyEvidence,
      asOf: input.now,
      policy: input.preferenceAggregationPolicy,
    });
    personalisation = "content-only";
  }

  const recommendation = recommendAnime({
    request: input.request,
    now: input.now,
    index: input.catalogue.index,
    preferences,
    aggregates,
    lexicalTerms: input.lexicalTerms,
    retrievalPolicy: input.retrievalPolicy,
    eligibilityMetadataById: input.catalogue.eligibilityMetadataById,
    catalogueSnapshotId: input.catalogue.generationId,
    eligibilityFreshnessPolicy: input.eligibilityFreshnessPolicy,
    userState: input.userState,
    itemProfilesById: input.catalogue.itemProfilesById as ReadonlyMap<CanonicalAnimeId, (typeof itemProfiles)[number]>,
    scoringPolicy: input.scoringPolicy,
    listPolicy: input.listPolicy,
    explanationPolicy: input.explanationPolicy,
  });

  return {
    schemaVersion: 1,
    catalogueSnapshotId: input.catalogue.generationId,
    identityRevision: input.catalogue.identityRevision,
    preferenceSnapshotRevision,
    personalisation,
    recommendation,
  };
}
