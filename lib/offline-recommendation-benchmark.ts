import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type {
  PreferenceEvidence,
  RecommendationRequest,
  UserPreferenceProfile,
} from "./domain/recommendation.ts";
import { buildAniListBenchmarkItemProfiles } from "./anilist-benchmark-profiles.ts";
import type { AniListBenchmarkSnapshot } from "./anilist-benchmark-snapshot.ts";
import {
  createRecommendationBenchmarkReviewPacketFromRetrieval,
  type CreateRecommendationBenchmarkPacketResult,
} from "./recommendation-benchmark-packet.ts";
import type { RecommendationBenchmarkQuery } from "./recommendation-benchmark-annotations.ts";
import { createAniListEligibilityMetadata } from "./anilist-eligibility-adapter.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import {
  recommendAnime,
  type RecommendationScoringPolicy,
  type RecommendationServiceResult,
} from "./recommendation-service.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";
import {
  aggregatePreferenceEvidence,
  type AggregatedPreferenceProfile,
} from "./recommendation-preferences.ts";
import { buildUserPreferenceProfile } from "./user-preference-profile.ts";
import {
  DEFAULT_CANDIDATE_RETRIEVAL_POLICY,
  retrieveRecommendationCandidates,
  type CandidateRetrievalPolicy,
  type CandidateRetrievalResult,
} from "./recommendation-retrieval.ts";

export type OfflineBenchmarkPreferenceEvidence = Omit<PreferenceEvidence,"itemId"> & {
  readonly itemId?: CanonicalAnimeId;
  readonly itemProviderId?: string | number;
};

export interface OfflineRecommendationBenchmarkQuery {
  readonly query: Omit<RecommendationBenchmarkQuery,"anchorEntityIds"> & {
    readonly anchorEntityIds?: readonly CanonicalAnimeId[];
    readonly anchorProviderIds?: readonly (string | number)[];
  };
  readonly request: Omit<RecommendationRequest,"anchorIds"> & {
    readonly anchorIds?: readonly CanonicalAnimeId[];
    readonly anchorProviderIds?: readonly (string | number)[];
  };
  readonly lexicalTerms?: readonly string[];
  readonly preferences?: UserPreferenceProfile;
  readonly aggregates?: AggregatedPreferenceProfile;
  readonly preferenceEvidence?: readonly OfflineBenchmarkPreferenceEvidence[];
  readonly editorialControlIds?: readonly CanonicalAnimeId[];
}

export interface OfflineRecommendationBenchmarkInput {
  readonly benchmarkId: string;
  readonly createdAt: string;
  readonly randomSeed: string;
  readonly randomControlCount: number;
  readonly baselinePopularCount?: number;
  readonly policy?: CandidateRetrievalPolicy;
  /**
   * Optional programmatic ranking adapter. Scoring remains injected; no
   * default ranking weights or uncalibrated production scorer are supplied.
   */
  readonly recommendationService?: {
    readonly scoringPolicy: RecommendationScoringPolicy;
    readonly listPolicy: RecommendationListOptimisationPolicy;
    readonly explanationPolicy: RecommendationExplanationPolicy;
    readonly eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy;
    readonly userState?: RecommendationEligibilityUserState;
  };
  readonly snapshot: AniListBenchmarkSnapshot;
  readonly queries: readonly OfflineRecommendationBenchmarkQuery[];
}

export interface OfflineRecommendationBenchmarkQueryResult {
  readonly queryId: string;
  readonly retrieval: CandidateRetrievalResult;
  readonly baselinePopularIds: readonly CanonicalAnimeId[];
  readonly reviewerPacket: CreateRecommendationBenchmarkPacketResult["reviewerPacket"];
  readonly annotationTemplate: CreateRecommendationBenchmarkPacketResult["annotationTemplate"];
  readonly privateSidecar: CreateRecommendationBenchmarkPacketResult["privateSidecar"];
  /** Private ranked output; never included in the blinded reviewer packet. */
  readonly recommendationService?: RecommendationServiceResult;
}

export interface OfflineRecommendationBenchmarkResult {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly createdAt: string;
  readonly indexDiagnostics: LocalAnimeIndex["diagnostics"];
  readonly queries: readonly OfflineRecommendationBenchmarkQueryResult[];
}

function assertCanonicalTimestamp(value: string, label: string): void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError(`${label} must be a canonical ISO timestamp`);
  }
}

function assertCount(value: number, label: string, maximum: number): void {
  if (!Number.isInteger(value) || value < 0 || value > maximum) {
    throw new RangeError(`${label} must be an integer from 0 to ${maximum}`);
  }
}

function sameIds(left: readonly CanonicalAnimeId[], right: readonly CanonicalAnimeId[]): boolean {
  if (left.length !== right.length) return false;
  const a = [...left].sort((x,y)=>x.localeCompare(y));
  const b = [...right].sort((x,y)=>x.localeCompare(y));
  return a.every((id,index)=>id===b[index]);
}

function resolveAnchorIds(
  snapshot: AniListBenchmarkSnapshot,
  canonicalIds: readonly CanonicalAnimeId[] | undefined,
  providerIds: readonly (string | number)[] | undefined,
  label: string,
): readonly CanonicalAnimeId[] {
  if (canonicalIds !== undefined && providerIds !== undefined) {
    throw new TypeError(`${label} must use benchmark IDs or provider IDs, not both`);
  }
  if (providerIds === undefined) return canonicalIds ?? [];
  const byProviderId = new Map(snapshot.items.map(item=>[item.providerIdentifier.id,item.benchmarkEntityId]));
  return providerIds.map(providerId=>{
    const key=String(providerId).trim();
    if (!/^[1-9][0-9]*$/.test(key)) throw new TypeError(`${label} contains an invalid AniList provider ID`);
    const canonicalId=byProviderId.get(key);
    if (!canonicalId) throw new TypeError(`${label} provider ID ${key} is absent from the frozen snapshot`);
    return canonicalId;
  });
}

function resolvePreferenceEvidence(
  snapshot: AniListBenchmarkSnapshot,
  evidence: readonly OfflineBenchmarkPreferenceEvidence[],
  asOf: string,
): readonly PreferenceEvidence[] {
  if (!evidence.length) throw new TypeError("preferenceEvidence must contain at least one event");
  const catalogueIds = new Set(snapshot.items.map(item=>item.benchmarkEntityId));
  const byProviderId = new Map(snapshot.items.map(item=>[item.providerIdentifier.id,item.benchmarkEntityId]));
  const asOfMs = Date.parse(asOf);
  return evidence.map((entry,index)=>{
    if (entry.itemId !== undefined && entry.itemProviderId !== undefined) {
      throw new TypeError(`Preference evidence ${index} must use a benchmark ID or provider ID, not both`);
    }
    let itemId = entry.itemId;
    if (entry.itemProviderId !== undefined) {
      const key=String(entry.itemProviderId).trim();
      if (!/^[1-9][0-9]*$/.test(key)) {
        throw new TypeError(`Preference evidence ${index} contains an invalid AniList provider ID`);
      }
      itemId=byProviderId.get(key);
      if (!itemId) throw new TypeError(`Preference evidence provider ID ${key} is absent from the frozen snapshot`);
    }
    if (!itemId || !catalogueIds.has(itemId)) {
      throw new TypeError(`Preference evidence ${index} item is absent from the frozen snapshot`);
    }
    if (!Number.isFinite(Date.parse(entry.occurredAt)) || Date.parse(entry.occurredAt) > asOfMs) {
      throw new TypeError(`Preference evidence ${index} must have a valid timestamp no later than the request`);
    }
    const { itemProviderId: _providerId, itemId: _sourceItemId, ...fields } = entry;
    return { ...fields, itemId };
  });
}

function selectPopularityBaseline(
  snapshot: AniListBenchmarkSnapshot,
  excludedIds: ReadonlySet<CanonicalAnimeId>,
  count: number,
): readonly CanonicalAnimeId[] {
  return snapshot.items
    .filter(item => item.popularity !== null && !excludedIds.has(item.benchmarkEntityId))
    .sort((a,b) =>
      (b.popularity ?? 0) - (a.popularity ?? 0) ||
      a.benchmarkEntityId.localeCompare(b.benchmarkEntityId),
    )
    .slice(0,count)
    .map(item=>item.benchmarkEntityId);
}

/**
 * Runs the candidate retrieval stack against a frozen AniList snapshot.
 * All index profiles and output candidate IDs stay in the benchmark namespace.
 * No network calls, live catalogue refreshes or model inference occur here.
 */
export function runOfflineRecommendationBenchmark(
  input: OfflineRecommendationBenchmarkInput,
): OfflineRecommendationBenchmarkResult {
  assertCanonicalTimestamp(input.createdAt,"createdAt");
  if (!input.benchmarkId.trim()) throw new TypeError("benchmarkId must be non-empty");
  if (!input.randomSeed.trim()) throw new TypeError("randomSeed must be non-empty");
  assertCount(input.randomControlCount,"randomControlCount",500);
  const baselinePopularCount = input.baselinePopularCount ?? 20;
  assertCount(baselinePopularCount,"baselinePopularCount",500);
  if (!input.queries.length) throw new TypeError("At least one benchmark query is required");

  if (Date.parse(input.createdAt) < Date.parse(input.snapshot.capturedAt)) {
    throw new TypeError("Benchmark run time cannot precede the frozen snapshot capture");
  }
  const catalogueIds = new Set(input.snapshot.items.map(item=>item.benchmarkEntityId));
  const profiles = buildAniListBenchmarkItemProfiles(input.snapshot);
  const index = new LocalAnimeIndex(profiles);
  const profileById = new Map(profiles.map(profile => [profile.canonicalId, profile] as const));
  const eligibilityMetadataById = input.recommendationService
    ? createAniListEligibilityMetadata(input.snapshot, input.snapshot.capturedAt)
    : undefined;
  const policy = input.policy ?? DEFAULT_CANDIDATE_RETRIEVAL_POLICY;
  const seenQueryIds = new Set<string>();
  const seenRequestIds = new Set<string>();
  const results: OfflineRecommendationBenchmarkQueryResult[] = [];

  for (const fixture of input.queries) {
    const queryAnchorIds = resolveAnchorIds(
      input.snapshot,
      fixture.query.anchorEntityIds,
      fixture.query.anchorProviderIds,
      `Query anchors for ${fixture.query.queryId}`,
    );
    const requestAnchorIds = resolveAnchorIds(
      input.snapshot,
      fixture.request.anchorIds,
      fixture.request.anchorProviderIds,
      `Request anchors for ${fixture.query.queryId}`,
    );
    const { anchorEntityIds: _queryAnchorIds, anchorProviderIds: _queryProviderIds, ...queryFields } = fixture.query;
    const { anchorIds: _requestAnchorIds, anchorProviderIds: _requestProviderIds, ...requestFields } = fixture.request;
    const query: RecommendationBenchmarkQuery = { ...queryFields, anchorEntityIds: queryAnchorIds };
    const request: RecommendationRequest = { ...requestFields, anchorIds: requestAnchorIds };
    if (!query.queryId.trim() || seenQueryIds.has(query.queryId)) {
      throw new TypeError("Benchmark query IDs must be unique and non-empty");
    }
    seenQueryIds.add(query.queryId);
    if (!request.requestId.trim() || seenRequestIds.has(request.requestId)) {
      throw new TypeError("Retrieval request IDs must be unique and non-empty");
    }
    seenRequestIds.add(request.requestId);
    if (Date.parse(request.requestedAt) < Date.parse(input.snapshot.capturedAt) ||
        Date.parse(request.requestedAt) > Date.parse(input.createdAt)) {
      throw new TypeError(`Request time must fall between snapshot capture and benchmark creation for ${query.queryId}`);
    }
    if (query.task !== request.task) throw new TypeError(`Task mismatch for query ${query.queryId}`);
    if (query.asOfDate !== input.snapshot.asOfDate) {
      throw new TypeError(`As-of date mismatch for query ${query.queryId}`);
    }
    if (!sameIds(query.anchorEntityIds,request.anchorIds ?? [])) {
      throw new TypeError(`Query anchors must match retrieval request anchors for ${query.queryId}`);
    }
    if (query.anchorEntityIds.some(id=>!catalogueIds.has(id))) {
      throw new TypeError(`Query anchor is absent from the frozen catalogue for ${query.queryId}`);
    }
    const hasPrebuiltPreferences = fixture.preferences !== undefined || fixture.aggregates !== undefined;
    if (hasPrebuiltPreferences && (fixture.preferences === undefined || fixture.aggregates === undefined)) {
      throw new TypeError(`Preference profile and aggregates must be supplied together for ${query.queryId}`);
    }
    if (fixture.preferenceEvidence !== undefined && hasPrebuiltPreferences) {
      throw new TypeError(`Use preferenceEvidence or prebuilt preferences/aggregates for ${query.queryId}, not both`);
    }
    let preferences = fixture.preferences;
    let aggregates = fixture.aggregates;
    if (fixture.preferenceEvidence !== undefined) {
      const evidence = resolvePreferenceEvidence(input.snapshot,fixture.preferenceEvidence,request.requestedAt);
      preferences = buildUserPreferenceProfile({
        evidence,
        itemProfiles: profiles,
        asOf: request.requestedAt,
      });
      aggregates = aggregatePreferenceEvidence({
        evidence,
        asOf: request.requestedAt,
      });
    }
    if (fixture.lexicalTerms?.some(term=>!term.trim())) {
      throw new TypeError(`Lexical terms cannot be blank for ${query.queryId}`);
    }

    const retrieval = retrieveRecommendationCandidates({
      index,
      request,
      preferences,
      aggregates,
      lexicalTerms: fixture.lexicalTerms,
      policy,
    });
    const anchorSet = new Set(query.anchorEntityIds);
    const baselinePopularIds = selectPopularityBaseline(
      input.snapshot,
      anchorSet,
      baselinePopularCount,
    );
    const recommendationService = input.recommendationService
      ? recommendAnime({
          request,
          now: request.requestedAt,
          index,
          preferences: preferences ?? buildUserPreferenceProfile({
            evidence: [],
            itemProfiles: profiles,
            asOf: request.requestedAt,
          }),
          aggregates: aggregates ?? aggregatePreferenceEvidence({
            evidence: [],
            asOf: request.requestedAt,
          }),
          lexicalTerms: fixture.lexicalTerms,
          retrievalPolicy: policy,
          eligibilityMetadataById: eligibilityMetadataById!,
          catalogueSnapshotId: input.snapshot.snapshotId,
          eligibilityFreshnessPolicy: input.recommendationService.eligibilityFreshnessPolicy,
          userState: input.recommendationService.userState ?? {
            blockedIds: [],
            hiddenIds: [],
            alreadySeenIds: [],
            inProgressIds: [],
            deferred: [],
          },
          itemProfilesById: profileById,
          scoringPolicy: input.recommendationService.scoringPolicy,
          listPolicy: input.recommendationService.listPolicy,
          explanationPolicy: input.recommendationService.explanationPolicy,
        })
      : undefined;
    const packet = createRecommendationBenchmarkReviewPacketFromRetrieval({
      benchmarkId: input.benchmarkId,
      createdAt: input.createdAt,
      query,
      snapshot: input.snapshot,
      retrieval,
      baselinePopularIds,
      editorialControlIds: fixture.editorialControlIds,
      randomControlCount: input.randomControlCount,
      randomSeed: `${input.randomSeed}:${query.queryId}`,
    });
    results.push({
      queryId: query.queryId,
      retrieval,
      baselinePopularIds,
      reviewerPacket: packet.reviewerPacket,
      annotationTemplate: packet.annotationTemplate,
      privateSidecar: packet.privateSidecar,
      recommendationService,
    });
  }

  return {
    schemaVersion: 1,
    benchmarkId: input.benchmarkId,
    catalogueSnapshotId: input.snapshot.snapshotId,
    createdAt: input.createdAt,
    indexDiagnostics: index.diagnostics,
    queries: results,
  };
}
