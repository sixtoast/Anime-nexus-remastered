import type { RecommendationRequest } from "./domain/recommendation.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { RecommendationPreferenceContext } from "./recommendation-feedback-service.ts";
import type { CandidateRetrievalPolicy } from "./recommendation-retrieval.ts";
import {
  recommendAnime,
  type RecommendationScoringPolicy,
  type RecommendationServiceResult,
} from "./recommendation-service.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";
import type { ProductionRecommendationCatalogueContext } from "./production-recommendation-context.ts";
import { buildUserPreferenceProjections } from "./user-preference-profile.ts";

export interface ProductionRecommendationRunInput {
  readonly request: RecommendationRequest;
  readonly now: string;
  readonly catalogue: ProductionRecommendationCatalogueContext;
  /** Null means no active learning consent; only a deterministic empty profile is used. */
  readonly preferenceContext: RecommendationPreferenceContext | null;
  readonly userState: RecommendationEligibilityUserState;
  readonly scoringPolicy: RecommendationScoringPolicy;
  readonly listPolicy: RecommendationListOptimisationPolicy;
  readonly explanationPolicy: RecommendationExplanationPolicy;
  readonly retrievalPolicy?: CandidateRetrievalPolicy;
  readonly lexicalTerms?: readonly string[];
}

export interface ProductionRecommendationRunResult {
  readonly schemaVersion: 1;
  readonly catalogueSnapshotId: string;
  readonly identityRevision: number;
  readonly eligibilityFreshnessPolicyVersion: string;
  readonly preferenceSnapshotRevision: number | null;
  readonly preferenceSource: "consented-ledger" | "cold-start";
  readonly recommendation: RecommendationServiceResult;
}

/**
 * Connect the production catalogue and consented preference projections to
 * the unified recommendation service. Scoring, list and explanation policies
 * remain explicit caller inputs; this wrapper introduces no ranking defaults.
 */
export function recommendAnimeFromProductionContext(
  input: ProductionRecommendationRunInput,
): ProductionRecommendationRunResult {
  const catalogue = input.catalogue;
  if (catalogue.schemaVersion !== 1 || !catalogue.catalogueSnapshotId.trim() ||
      !Number.isSafeInteger(catalogue.identityRevision) || catalogue.identityRevision < 0 ||
      catalogue.index.size !== catalogue.itemProfilesById.size ||
      catalogue.index.size !== catalogue.eligibilityMetadataById.size) {
    throw new TypeError("Production recommendation inputs do not share one complete catalogue context");
  }
  for (const [id, profile] of catalogue.itemProfilesById) {
    if (profile.canonicalId !== id || !catalogue.eligibilityMetadataById.has(id)) {
      throw new TypeError("Production ItemProfile map contains a mismatched or unpaired canonical ID");
    }
  }
  for (const [id, metadata] of catalogue.eligibilityMetadataById) {
    if (metadata.canonicalId !== id || !catalogue.itemProfilesById.has(id) ||
        metadata.catalogueSnapshotId !== catalogue.catalogueSnapshotId ||
        metadata.capturedAt !== catalogue.snapshotCreatedAt) {
      throw new TypeError("Production eligibility metadata does not match the active catalogue generation");
    }
  }

  const preference = input.preferenceContext ?? buildUserPreferenceProjections({
    evidence: [],
    itemProfiles: [],
    asOf: input.now,
  });
  if (preference.preferences.generatedAt !== input.now ||
      preference.aggregates.generatedAt !== input.now) {
    throw new TypeError("Preference profile and aggregates must match the recommendation as-of timestamp");
  }
  if (input.preferenceContext &&
      (!Number.isSafeInteger(input.preferenceContext.snapshotRevision) ||
        input.preferenceContext.snapshotRevision < 0)) {
    throw new RangeError("Preference snapshot revision must be a non-negative safe integer");
  }

  const recommendation = recommendAnime({
    request: input.request,
    now: input.now,
    index: catalogue.index,
    preferences: preference.preferences,
    aggregates: preference.aggregates,
    eligibilityMetadataById: catalogue.eligibilityMetadataById,
    catalogueSnapshotId: catalogue.catalogueSnapshotId,
    eligibilityFreshnessPolicy: catalogue.eligibilityFreshnessPolicy,
    userState: input.userState,
    itemProfilesById: catalogue.itemProfilesById,
    scoringPolicy: input.scoringPolicy,
    listPolicy: input.listPolicy,
    explanationPolicy: input.explanationPolicy,
    retrievalPolicy: input.retrievalPolicy,
    lexicalTerms: input.lexicalTerms,
  });

  return {
    schemaVersion: 1,
    catalogueSnapshotId: catalogue.catalogueSnapshotId,
    identityRevision: catalogue.identityRevision,
    eligibilityFreshnessPolicyVersion: catalogue.eligibilityFreshnessPolicy.policyVersion,
    preferenceSnapshotRevision: input.preferenceContext?.snapshotRevision ?? null,
    preferenceSource: input.preferenceContext ? "consented-ledger" : "cold-start",
    recommendation,
  };
}
