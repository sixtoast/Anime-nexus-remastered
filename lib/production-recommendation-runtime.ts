import type { RecommendationRequest, UserPreferenceProfile } from "./domain/recommendation.ts";
import {
  aggregatePreferenceEvidence,
  type AggregatedPreferenceProfile,
  type PreferenceAggregationPolicy,
} from "./recommendation-preferences.ts";
import type { TasteClusterPolicy } from "./preference-clusters.ts";
import type { LocalAnimeIndexPolicy } from "./local-anime-index.ts";
import {
  createLocalAnimeIndexFromSnapshot,
  type ProductionCatalogueSnapshot,
} from "./production-catalogue-snapshot.ts";
import {
  attachProductionEligibilityMetadataSnapshotId,
} from "./production-eligibility-metadata.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { CandidateRetrievalPolicy } from "./recommendation-retrieval.ts";
import {
  buildUserPreferenceProfile,
} from "./user-preference-profile.ts";
import type { RecommendationFeedbackService } from "./recommendation-feedback-service.ts";
import {
  recommendAnime,
  type RecommendationScoringPolicy,
  type RecommendationServiceResult,
} from "./recommendation-service.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";

export interface ProductionRecommendationRuntimeResult {
  readonly recommendation: RecommendationServiceResult;
  readonly runtime: {
    readonly catalogueGenerationId: string;
    readonly identityRevision: number;
    readonly indexedProfileCount: number;
    readonly eligibilityMetadataRecordCount: number;
    readonly missingEligibilityMetadataCount: number;
    readonly preferenceSnapshotRevision: number | null;
    readonly hasConsentedPreferenceSnapshot: boolean;
    readonly preferenceEvidenceUsedCount: number;
  };
}

/**
 * Compose one validated immutable production catalogue generation and one
 * revision-verified consented preference snapshot into the single recommender.
 *
 * The feedback service builds profile + aggregate projections from one ledger
 * revision and one evidence array. A null result (no consent, withdrawal or
 * unverifiable concurrent mutation) is treated as an empty preference profile;
 * explicit request intent and eligibility state can still be used.
 *
 * Persistence, catalogue activation and request transport remain the caller's
 * responsibility. The scorer is injected and is not calibrated here.
 */
export async function runProductionRecommendation(input: {
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly request: RecommendationRequest;
  readonly now: string;
  readonly feedbackService: Pick<RecommendationFeedbackService, "buildPreferenceSnapshot">;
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

  // This helper validates the snapshot's content hash, generation ID, profile
  // ordering, eligibility/profile identity alignment and metadata provenance.
  const index = createLocalAnimeIndexFromSnapshot(input.snapshot, input.indexPolicy);
  const itemProfilesById = new Map(
    input.snapshot.profiles.map(profile => [profile.canonicalId, profile] as const),
  );
  const eligibilityContentById = new Map(
    input.snapshot.eligibilityMetadata.map(record => [record.canonicalId, record] as const),
  );
  const eligibilityMetadataById = attachProductionEligibilityMetadataSnapshotId(
    eligibilityContentById,
    input.snapshot.generationId,
  );

  // The feedback service guarantees both projections share the same verified
  // ledger revision, evidence array, aggregation policy and as-of timestamp.
  const preferenceSnapshot = await input.feedbackService.buildPreferenceSnapshot({
    asOf: input.now,
    itemProfiles: input.snapshot.profiles,
    aggregationPolicy: input.aggregationPolicy,
    clusterPolicy: input.clusterPolicy,
  });

  let preferences: UserPreferenceProfile;
  let aggregates: AggregatedPreferenceProfile;
  if (preferenceSnapshot) {
    if (preferenceSnapshot.asOf !== input.now ||
        preferenceSnapshot.preferences.generatedAt !== input.now ||
        preferenceSnapshot.aggregates.generatedAt !== input.now) {
      throw new TypeError("Preference snapshot timestamp does not match the recommendation request");
    }
    preferences = preferenceSnapshot.preferences;
    aggregates = preferenceSnapshot.aggregates;
  } else {
    // No consent or an unverifiable ledger revision must not block discovery.
    // Build a cold-start profile with no historical preference evidence.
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
    index,
    preferences,
    aggregates,
    lexicalTerms: input.lexicalTerms,
    retrievalPolicy: input.retrievalPolicy,
    eligibilityMetadataById,
    catalogueSnapshotId: input.snapshot.generationId,
    eligibilityFreshnessPolicy: input.eligibilityFreshnessPolicy,
    userState: input.userState,
    itemProfilesById,
    scoringPolicy: input.scoringPolicy,
    listPolicy: input.listPolicy,
    explanationPolicy: input.explanationPolicy,
  });

  return {
    recommendation,
    runtime: {
      catalogueGenerationId: input.snapshot.generationId,
      identityRevision: input.snapshot.identityRevision,
      indexedProfileCount: input.snapshot.profileCount,
      eligibilityMetadataRecordCount: eligibilityMetadataById.size,
      missingEligibilityMetadataCount: Math.max(
        0,
        input.snapshot.profileCount - eligibilityMetadataById.size,
      ),
      preferenceSnapshotRevision: preferenceSnapshot?.snapshotRevision ?? null,
      hasConsentedPreferenceSnapshot: preferenceSnapshot !== null,
      preferenceEvidenceUsedCount: preferences.stableEvidence.length,
    },
  };
}
