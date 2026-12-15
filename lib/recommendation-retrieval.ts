import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  validateRecommendationRequest,
  type ItemFeatureKey,
  type RecommendationRequest,
  type UserPreferenceProfile,
  type AnimeRelationshipType,
} from "./domain/recommendation.ts";
import type { AggregatedPreferenceProfile } from "./recommendation-preferences.ts";
import {
  LocalAnimeIndex,
  type LocalIndexHit,
  type LocalPreferenceFeatureHit,
  type LocalPreferenceRetrievalChannel,
} from "./local-anime-index.ts";

export type CandidateRetrievalChannel =
  | "preference-profile"
  | "explicit-feature-target"
  | "item-neighbour"
  | "lexical"
  | "relationship-graph";

export interface CandidateRetrievalPolicy {
  readonly maximumCandidates: number;
  readonly channelQuotas: Readonly<Record<CandidateRetrievalChannel, number>>;
}

export const DEFAULT_CANDIDATE_RETRIEVAL_POLICY: CandidateRetrievalPolicy = {
  maximumCandidates: 300,
  channelQuotas: {
    "preference-profile": 180,
    "explicit-feature-target": 120,
    "item-neighbour": 100,
    lexical: 100,
    "relationship-graph": 100,
  },
};

export interface CandidateRetrievalContribution {
  readonly channel: CandidateRetrievalChannel;
  readonly score?: number;
  readonly evidenceRefs: readonly string[];
  readonly matchedFeatures?: readonly ItemFeatureKey[];
  readonly preferenceChannels?: readonly LocalPreferenceRetrievalChannel[];
  readonly relationTypes?: readonly AnimeRelationshipType[];
}

export interface RetrievedRecommendationCandidate {
  readonly canonicalId: CanonicalAnimeId;
  /** Admission order only; not a cross-channel relevance rank. */
  readonly retrievalOrder: number;
  readonly contributions: readonly CandidateRetrievalContribution[];
  readonly channelCount: number;
  readonly evidenceRefs: readonly string[];
}

export interface CandidateRetrievalChannelDiagnostic {
  readonly channel: CandidateRetrievalChannel;
  readonly returnedCount: number;
  readonly admittedCount: number;
  /** Observed candidates beyond the channel quota; a lower bound if sourceTruncated. */
  readonly quotaDroppedCount: number;
  readonly globalDroppedCount: number;
  readonly anchorExcludedCount: number;
  /** True when the channel hit its bounded local scan limit; more candidates may exist. */
  readonly sourceTruncated: boolean;
}

export interface CandidateRetrievalChannelCandidateSet {
  readonly channel: CandidateRetrievalChannel;
  /** Candidate IDs returned before the channel quota and global cap. Sorted, with no rank leakage. */
  readonly candidateIds: readonly CanonicalAnimeId[];
  /** Candidate IDs retained by the channel quota, before the global cap. */
  readonly postQuotaCandidateIds: readonly CanonicalAnimeId[];
  readonly sourceTruncated: boolean;
}

export interface CandidateRetrievalResult {
  readonly schemaVersion: 1;
  readonly candidates: readonly RetrievedRecommendationCandidate[];
  /** Internal audit sidecar. Do not expose to reviewers; use it for pooling and channel evaluation. */
  readonly channelCandidates?: readonly CandidateRetrievalChannelCandidateSet[];
  readonly diagnostics: {
    readonly task: RecommendationRequest["task"];
    readonly requestedLimit: number;
    readonly maximumCandidates: number;
    readonly candidateCount: number;
    readonly uniqueCandidateCount: number;
    readonly duplicateChannelContributions: number;
    readonly globallyTruncated: boolean;
    readonly channels: readonly CandidateRetrievalChannelDiagnostic[];
  };
}

interface RawCandidate {
  readonly canonicalId: CanonicalAnimeId;
  readonly contribution: CandidateRetrievalContribution;
}

interface ChannelBatch {
  readonly channel: CandidateRetrievalChannel;
  readonly rawCandidates: readonly RawCandidate[];
  readonly candidates: readonly RawCandidate[];
  readonly quotaDroppedCount: number;
  readonly anchorExcludedCount: number;
  readonly sourceTruncated: boolean;
}

const RETRIEVAL_CHANNELS: readonly CandidateRetrievalChannel[] = [
  "preference-profile",
  "explicit-feature-target",
  "item-neighbour",
  "lexical",
  "relationship-graph",
];

function validatePolicy(policy: CandidateRetrievalPolicy): void {
  if (!Number.isInteger(policy.maximumCandidates) ||
      policy.maximumCandidates < 1 || policy.maximumCandidates > 5000) {
    throw new RangeError("maximumCandidates must be an integer from 1 to 5000");
  }
  if (!policy.channelQuotas || typeof policy.channelQuotas !== "object" ||
      Array.isArray(policy.channelQuotas)) {
    throw new TypeError("channelQuotas must define exactly one quota for every retrieval channel");
  }
  const configuredChannels = Object.keys(policy.channelQuotas).sort();
  const expectedChannels = [...RETRIEVAL_CHANNELS].sort();
  if (configuredChannels.length !== expectedChannels.length ||
      configuredChannels.some((channel, index) => channel !== expectedChannels[index])) {
    throw new TypeError(
      `channelQuotas must define exactly these channels: ${expectedChannels.join(", ")}`,
    );
  }
  for (const channel of RETRIEVAL_CHANNELS) {
    const quota = policy.channelQuotas[channel];
    if (!Number.isInteger(quota) || quota < 0 || quota > 500) {
      throw new RangeError(`Invalid candidate quota for ${channel}`);
    }
  }
}

function preferenceCandidate(hit: LocalPreferenceFeatureHit): RawCandidate {
  return {
    canonicalId: hit.canonicalId,
    contribution: {
      channel: "preference-profile",
      evidenceRefs: hit.evidenceRefs,
      matchedFeatures: hit.matchedFeatures,
      preferenceChannels: hit.channels,
    },
  };
}

function scoredCandidate(
  channel: Exclude<CandidateRetrievalChannel, "preference-profile">,
  hit: LocalIndexHit,
): RawCandidate {
  return {
    canonicalId: hit.canonicalId,
    contribution: {
      channel,
      score: hit.score,
      evidenceRefs: hit.evidenceRefs,
      relationTypes: hit.relationTypes,
    },
  };
}

function makeBatch(
  channel: CandidateRetrievalChannel,
  rawCandidates: readonly RawCandidate[],
  quota: number,
  sourceTruncated: boolean,
  excludedAnchors: ReadonlySet<CanonicalAnimeId>,
): ChannelBatch {
  const eligibleCandidates = rawCandidates.filter(candidate => !excludedAnchors.has(candidate.canonicalId));
  return {
    channel,
    rawCandidates: eligibleCandidates,
    candidates: eligibleCandidates.slice(0, quota),
    quotaDroppedCount: Math.max(0, eligibleCandidates.length - quota),
    anchorExcludedCount: rawCandidates.length - eligibleCandidates.length,
    sourceTruncated,
  };
}

const INDEX_CHANNEL_SCAN_LIMIT = 500;
const PREFERENCE_CHANNEL_SCAN_LIMIT = 5000;

/**
 * Multi-channel candidate union. Channel scores remain local to their retrieval
 * methods and are never added or compared across channels.
 */
export function retrieveRecommendationCandidates(input: {
  readonly index: LocalAnimeIndex;
  readonly request: RecommendationRequest;
  readonly preferences?: UserPreferenceProfile;
  readonly aggregates?: AggregatedPreferenceProfile;
  readonly lexicalTerms?: readonly string[];
  readonly policy?: CandidateRetrievalPolicy;
}): CandidateRetrievalResult {
  const request = validateRecommendationRequest(input.request);
  const policy = input.policy ?? DEFAULT_CANDIDATE_RETRIEVAL_POLICY;
  validatePolicy(policy);
  if (Boolean(input.preferences) !== Boolean(input.aggregates)) {
    throw new TypeError("Preference profile and aggregate snapshot must be supplied together");
  }
  if (request.task === "franchise_next" && !request.anchorIds?.length) {
    throw new TypeError("franchise_next requires at least one canonical anchor ID");
  }

  const batches: ChannelBatch[] = [];
  const quota = (channel: CandidateRetrievalChannel) => policy.channelQuotas[channel];
  const includePersonalTaste = request.task !== "franchise_next";
  const anchors = request.anchorIds ?? [];
  const excludedAnchors = new Set(anchors);

  if (includePersonalTaste && input.preferences && input.aggregates && quota("preference-profile") > 0) {
    const limit = PREFERENCE_CHANNEL_SCAN_LIMIT;
    const result = input.index.searchByPreferenceProfile({
      preferences: input.preferences,
      aggregates: input.aggregates,
      // Explicit request intent is retrieved as its own auditable channel below.
      limit,
    });
    batches.push(makeBatch(
      "preference-profile",
      result.hits.map(preferenceCandidate),
      quota("preference-profile"),
      result.diagnostics.truncated,
      excludedAnchors,
    ));
  }

  if (includePersonalTaste && request.featureTargets?.length &&
      quota("explicit-feature-target") > 0) {
    const limit = INDEX_CHANNEL_SCAN_LIMIT;
    const hits = input.index.searchByFeatureTargets(request.featureTargets, limit);
    batches.push(makeBatch(
      "explicit-feature-target",
      hits.map((hit) => scoredCandidate("explicit-feature-target", hit)),
      quota("explicit-feature-target"),
      hits.length === INDEX_CHANNEL_SCAN_LIMIT,
      excludedAnchors,
    ));
  }

  if ((request.task === "similar_to_title" || request.task === "because_you_liked") &&
      anchors.length > 0 && quota("item-neighbour") > 0) {
    const limit = INDEX_CHANNEL_SCAN_LIMIT;
    const hits = input.index.searchSimilar(anchors, limit);
    batches.push(makeBatch(
      "item-neighbour",
      hits.map((hit) => scoredCandidate("item-neighbour", hit)),
      quota("item-neighbour"),
      hits.length === INDEX_CHANNEL_SCAN_LIMIT,
      excludedAnchors,
    ));
  }

  if (input.lexicalTerms?.length && quota("lexical") > 0) {
    const limit = INDEX_CHANNEL_SCAN_LIMIT;
    const hits = input.index.searchLexical(input.lexicalTerms, limit);
    batches.push(makeBatch(
      "lexical",
      hits.map((hit) => scoredCandidate("lexical", hit)),
      quota("lexical"),
      hits.length === INDEX_CHANNEL_SCAN_LIMIT,
      excludedAnchors,
    ));
  }

  if (anchors.length > 0 && quota("relationship-graph") > 0) {
    const relations: readonly AnimeRelationshipType[] | undefined =
      request.task === "franchise_next"
        ? ["sequel", "prequel", "parent", "side-story", "spin-off", "same-franchise", "adaptation"]
        : undefined;
    const limit = INDEX_CHANNEL_SCAN_LIMIT;
    const hits = input.index.searchRelated(anchors, relations, limit);
    batches.push(makeBatch(
      "relationship-graph",
      hits.map((hit) => scoredCandidate("relationship-graph", hit)),
      quota("relationship-graph"),
      hits.length === INDEX_CHANNEL_SCAN_LIMIT,
      excludedAnchors,
    ));
  }

  const admitted = new Map<CanonicalAnimeId, {
    retrievalOrder: number;
    contributions: Map<CandidateRetrievalChannel, CandidateRetrievalContribution>;
    evidenceRefs: Set<string>;
  }>();
  const cursors = new Map<CandidateRetrievalChannel, number>(
    batches.map((batch) => [batch.channel, 0]),
  );
  let duplicateChannelContributions = 0;
  const globalDropped = new Map<CandidateRetrievalChannel, number>();
  let progressed = true;

  while (progressed) {
    progressed = false;
    for (const batch of batches) {
      const cursor = cursors.get(batch.channel) ?? 0;
      const candidate = batch.candidates[cursor];
      if (!candidate) continue;
      cursors.set(batch.channel, cursor + 1);
      progressed = true;

      const existing = admitted.get(candidate.canonicalId);
      if (existing) {
        duplicateChannelContributions += 1;
        existing.contributions.set(batch.channel, candidate.contribution);
        for (const ref of candidate.contribution.evidenceRefs) existing.evidenceRefs.add(ref);
      } else if (admitted.size < policy.maximumCandidates) {
        const contributions = new Map<CandidateRetrievalChannel, CandidateRetrievalContribution>([[batch.channel, candidate.contribution]]);
        admitted.set(candidate.canonicalId, {
          retrievalOrder: admitted.size,
          contributions,
          evidenceRefs: new Set(candidate.contribution.evidenceRefs),
        });
      } else {
        globalDropped.set(batch.channel, (globalDropped.get(batch.channel) ?? 0) + 1);
      }
    }
  }

  const candidates: RetrievedRecommendationCandidate[] = [...admitted.entries()].map(([canonicalId, value]) => ({
    canonicalId,
    retrievalOrder: value.retrievalOrder,
    contributions: [...value.contributions.values()],
    channelCount: value.contributions.size,
    evidenceRefs: [...value.evidenceRefs].sort(),
  }));

  const channels = batches.map((batch): CandidateRetrievalChannelDiagnostic => ({
    channel: batch.channel,
    returnedCount: batch.rawCandidates.length,
    admittedCount: candidates.filter((candidate) =>
      candidate.contributions.some((contribution) => contribution.channel === batch.channel),
    ).length,
    quotaDroppedCount: batch.quotaDroppedCount,
    globalDroppedCount: globalDropped.get(batch.channel) ?? 0,
    anchorExcludedCount: batch.anchorExcludedCount,
    sourceTruncated: batch.sourceTruncated,
  }));

  return {
    schemaVersion: 1,
    candidates,
    channelCandidates: batches.map(batch => ({
      channel: batch.channel,
      candidateIds: batch.rawCandidates.map(item => item.canonicalId).sort((a,b) => a.localeCompare(b)),
      postQuotaCandidateIds: batch.candidates.map(item => item.canonicalId).sort((a,b) => a.localeCompare(b)),
      sourceTruncated: batch.sourceTruncated,
    })),
    diagnostics: {
      task: request.task,
      requestedLimit: request.limit,
      maximumCandidates: policy.maximumCandidates,
      candidateCount: candidates.length,
      uniqueCandidateCount: candidates.length,
      duplicateChannelContributions,
      globallyTruncated: [...globalDropped.values()].some((count) => count > 0),
      channels,
    },
  };
}
