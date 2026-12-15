import type { PreferenceEvidence, RecommendationRequest } from "./domain/recommendation.ts";
import {
  aggregatePreferenceEvidence,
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
    readonly learningConsent: "granted" | "withdrawn";
    readonly preferenceEvidenceReceivedCount: number;
    readonly preferenceEvidenceUsedCount: number;
  };
}

/**
 * Compose one validated immutable production catalogue generation and a
 * consent-aware preference projection into the single recommendation service.
 *
 * This is a pure runtime adapter: persistence, catalogue activation, feedback
 * storage and request transport remain the responsibility of their callers.
 * The scoring policy is deliberately injected; this module does not calibrate
 * or invent ranking weights.
 */
export function runProductionRecommendation(input: {
  readonly snapshot: ProductionCatalogueSnapshot;
  readonly request: RecommendationRequest;
  readonly now: string;
  readonly preferenceEvidence: readonly PreferenceEvidence[];
  readonly learningConsent: "granted" | "withdrawn";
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
}): ProductionRecommendationRuntimeResult {
  if (!Number.isFinite(Date.parse(input.now)) ||
      new Date(input.now).toISOString() !== input.now) {
    throw new TypeError("Production recommendation now must be a canonical ISO timestamp");
  }
  if (input.learningConsent !== "granted" && input.learningConsent !== "withdrawn") {
    throw new TypeError("Production recommendation requires an explicit learning-consent state");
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

  // Consent withdrawal overrides any accidentally supplied cached projection.
  const preferenceEvidence = input.learningConsent === "granted"
    ? input.preferenceEvidence
    : [];
  const preferences = buildUserPreferenceProfile({
    evidence: preferenceEvidence,
    itemProfiles: input.snapshot.profiles,
    asOf: input.now,
    aggregationPolicy: input.aggregationPolicy,
    clusterPolicy: input.clusterPolicy,
  });
  const aggregates = aggregatePreferenceEvidence({
    evidence: preferenceEvidence,
    asOf: input.now,
    policy: input.aggregationPolicy,
  });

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
      learningConsent: input.learningConsent,
      preferenceEvidenceReceivedCount: input.preferenceEvidence.length,
      preferenceEvidenceUsedCount: preferences.stableEvidence.length,
    },
  };
}
