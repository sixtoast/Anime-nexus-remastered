import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type {
  CandidateRetrievalChannel,
  CandidateRetrievalResult,
} from "./recommendation-retrieval.ts";

export interface CandidateRecallJudgement {
  readonly queryId: string;
  /** Binary relevance labels from a documented human judgement process. */
  readonly relevantCanonicalIds: readonly CanonicalAnimeId[];
  /** Explicit, documented slices; never inferred from missing profile fields. */
  readonly sliceLabels?: readonly string[];
  readonly retrieval: CandidateRetrievalResult;
}

export interface CandidateRecallEvaluationInput {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly catalogueItemCount: number;
  readonly cutoffs?: readonly number[];
  readonly judgements: readonly CandidateRecallJudgement[];
}

export interface RecallMetric {
  readonly relevantCount: number;
  readonly retrievedRelevantCount: number;
  readonly recall: number | null;
}

export interface ChannelRecallMetric extends RecallMetric {
  readonly channel: CandidateRetrievalChannel;
  readonly preQuotaRetrievedRelevantCount: number;
  readonly preQuotaRecall: number | null;
  readonly postQuotaRetrievedRelevantCount: number;
  readonly postQuotaRecall: number | null;
  readonly quotaDroppedRelevantCount: number;
  readonly globalCapDroppedRelevantCount: number;
  readonly exclusiveRelevantCount: number;
  readonly exclusiveRecall: number | null;
  readonly returnedCandidateCount: number;
  readonly quotaDroppedCount: number;
  readonly globalDroppedCount: number;
  readonly anchorExcludedCount: number;
  readonly sourceTruncatedQueryCount: number;
}

export interface CandidateRecallEvaluationReport {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly catalogueItemCount: number;
  readonly evaluatedQueryCount: number;
  readonly queriesWithRelevantItems: number;
  readonly uniqueRetrievedCatalogueItems: number;
  readonly catalogueCoverage: number | null;
  readonly overall: RecallMetric;
  readonly byTask: Readonly<Record<string, RecallMetric>>;
  readonly bySlice: Readonly<Record<string, RecallMetric>>;
  readonly byChannel: readonly ChannelRecallMetric[];
  readonly channelPairwiseJaccard: readonly {
    readonly left: CandidateRetrievalChannel;
    readonly right: CandidateRetrievalChannel;
    readonly jaccard: number | null;
  }[];
  readonly notes: readonly string[];
}

const CHANNELS: readonly CandidateRetrievalChannel[] = [
  "preference-profile",
  "explicit-feature-target",
  "item-neighbour",
  "lexical",
  "relationship-graph",
];

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

function validateInput(input: CandidateRecallEvaluationInput): void {
  if (input.schemaVersion !== 1) throw new TypeError("Unsupported candidate recall benchmark schema");
  if (!input.benchmarkId.trim() || !input.catalogueSnapshotId.trim()) {
    throw new TypeError("Benchmark and catalogue snapshot IDs are required");
  }
  if (!Number.isInteger(input.catalogueItemCount) || input.catalogueItemCount < 1) {
    throw new RangeError("catalogueItemCount must be a positive integer");
  }
  if (!Array.isArray(input.judgements) || input.judgements.length === 0) {
    throw new TypeError("At least one judgement is required");
  }
  const queryIds = new Set<string>();
  for (const judgement of input.judgements) {
    if (!judgement.queryId.trim() || queryIds.has(judgement.queryId)) {
      throw new TypeError("Judgement query IDs must be non-empty and unique");
    }
    queryIds.add(judgement.queryId);
    if (!Array.isArray(judgement.relevantCanonicalIds)) {
      throw new TypeError("Relevant canonical IDs must be an array");
    }
    if (new Set(judgement.relevantCanonicalIds).size !== judgement.relevantCanonicalIds.length) {
      throw new TypeError(`Duplicate relevance label in query ${judgement.queryId}`);
    }
    if (judgement.relevantCanonicalIds.length > input.catalogueItemCount) {
      throw new RangeError(`Relevant labels exceed catalogue size for query ${judgement.queryId}`);
    }
    if (judgement.retrieval.channelCandidates) {
      const seenChannels = new Set<CandidateRetrievalChannel>();
      for (const channelSet of judgement.retrieval.channelCandidates) {
        if (!CHANNELS.includes(channelSet.channel) || seenChannels.has(channelSet.channel)) {
          throw new TypeError("Channel candidate sets must use unique known channels");
        }
        seenChannels.add(channelSet.channel);
        if (new Set(channelSet.candidateIds).size !== channelSet.candidateIds.length ||
            new Set(channelSet.postQuotaCandidateIds).size !== channelSet.postQuotaCandidateIds.length) {
          throw new TypeError("Channel candidate IDs must be unique within each stage");
        }
        const preQuota = new Set(channelSet.candidateIds);
        if (channelSet.postQuotaCandidateIds.some((id: CanonicalAnimeId) => !preQuota.has(id))) {
          throw new TypeError("Post-quota candidates must be a subset of pre-quota candidates");
        }
      }
    }
  }
  const cutoffs = input.cutoffs ?? [];
  if (cutoffs.length > 0) {
    throw new TypeError("Cutoff metrics require an explicit ranked result; retrieval admission order is not a rank");
  }
}

function aggregateRecall(
  judgements: readonly CandidateRecallJudgement[],
): RecallMetric {
  let relevantCount = 0;
  let retrievedRelevantCount = 0;
  for (const judgement of judgements) {
    const relevant = new Set(judgement.relevantCanonicalIds);
    relevantCount += relevant.size;
    const retrieved = new Set(judgement.retrieval.candidates.map((candidate) => candidate.canonicalId));
    for (const id of relevant) if (retrieved.has(id)) retrievedRelevantCount += 1;
  }
  return {
    relevantCount,
    retrievedRelevantCount,
    recall: ratio(retrievedRelevantCount, relevantCount),
  };
}

interface ChannelCandidateSets {
  readonly preQuota: ReadonlySet<CanonicalAnimeId>;
  readonly postQuota: ReadonlySet<CanonicalAnimeId>;
  readonly sourceTruncated: boolean;
}

function channelCandidateSets(
  retrieval: CandidateRetrievalResult,
  channel: CandidateRetrievalChannel,
): ChannelCandidateSets {
  const retained = retrieval.channelCandidates?.find(item => item.channel === channel);
  if (retained) {
    return {
      preQuota: new Set(retained.candidateIds),
      postQuota: new Set(retained.postQuotaCandidateIds),
      sourceTruncated: retained.sourceTruncated,
    };
  }
  // Backward compatibility for archived retrieval results created before
  // channel-level candidate sidecars were introduced.
  const admitted = new Set(retrieval.candidates
    .filter(candidate => candidate.contributions.some(item => item.channel === channel))
    .map(candidate => candidate.canonicalId));
  return {
    preQuota: admitted,
    postQuota: admitted,
    sourceTruncated: retrieval.diagnostics.channels.find(item => item.channel === channel)?.sourceTruncated ?? false,
  };
}


/**
 * Evaluates candidate-set recall only. retrievalOrder is admission order, not a
 * relevance rank, so this function deliberately does not compute Recall@K/MRR.
 */
export function evaluateCandidateRecall(
  input: CandidateRecallEvaluationInput,
): CandidateRecallEvaluationReport {
  validateInput(input);
  const retrievedUnion = new Set<string>();
  const taskGroups = new Map<string, CandidateRecallJudgement[]>();
  const sliceGroups = new Map<string, CandidateRecallJudgement[]>();
  const channelReturned = new Map<CandidateRetrievalChannel, number>();
  const channelQuotaDropped = new Map<CandidateRetrievalChannel, number>();
  const channelGlobalDropped = new Map<CandidateRetrievalChannel, number>();
  const channelAnchorExcluded = new Map<CandidateRetrievalChannel, number>();
  const channelExclusiveRelevant = new Map<CandidateRetrievalChannel, number>();
  const channelSourceTruncated = new Map<CandidateRetrievalChannel, number>();
  let allRelevantCount = 0;

  for (const channel of CHANNELS) {
    channelReturned.set(channel, 0);
    channelQuotaDropped.set(channel, 0);
    channelGlobalDropped.set(channel, 0);
    channelAnchorExcluded.set(channel, 0);
    channelExclusiveRelevant.set(channel, 0);
    channelSourceTruncated.set(channel, 0);
  }

  for (const judgement of input.judgements) {
    const task = judgement.retrieval.diagnostics.task;
    const taskGroup = taskGroups.get(task) ?? [];
    taskGroup.push(judgement);
    taskGroups.set(task, taskGroup);
    for (const slice of judgement.sliceLabels ?? []) {
      const group = sliceGroups.get(slice) ?? [];
      group.push(judgement);
      sliceGroups.set(slice, group);
    }

    const relevant = new Set(judgement.relevantCanonicalIds);
    allRelevantCount += relevant.size;
    for (const candidate of judgement.retrieval.candidates) {
      retrievedUnion.add(candidate.canonicalId);
    }

    const setsByChannel = new Map(CHANNELS.map(channel => [
      channel,
      channelCandidateSets(judgement.retrieval, channel),
    ] as const));
    for (const id of relevant) {
      const contributingChannels = CHANNELS.filter(channel =>
        setsByChannel.get(channel)!.preQuota.has(id),
      );
      if (contributingChannels.length === 1) {
        const onlyChannel = contributingChannels[0];
        channelExclusiveRelevant.set(
          onlyChannel,
          (channelExclusiveRelevant.get(onlyChannel) ?? 0) + 1,
        );
      }
    }

    for (const channel of CHANNELS) {
      const sets = setsByChannel.get(channel)!;
      const diagnostic = judgement.retrieval.diagnostics.channels.find(item => item.channel === channel);
      const hasChannelSidecar = judgement.retrieval.channelCandidates?.some(item => item.channel === channel) ?? false;
      const returnedCount = hasChannelSidecar
        ? sets.preQuota.size
        : diagnostic?.returnedCount ?? sets.preQuota.size;
      channelReturned.set(channel, (channelReturned.get(channel) ?? 0) + returnedCount);
      if (sets.sourceTruncated) {
        channelSourceTruncated.set(channel, (channelSourceTruncated.get(channel) ?? 0) + 1);
      }
    }
    for (const diagnostic of judgement.retrieval.diagnostics.channels) {
      channelQuotaDropped.set(diagnostic.channel,
        (channelQuotaDropped.get(diagnostic.channel) ?? 0) + diagnostic.quotaDroppedCount);
      channelGlobalDropped.set(diagnostic.channel,
        (channelGlobalDropped.get(diagnostic.channel) ?? 0) + diagnostic.globalDroppedCount);
      channelAnchorExcluded.set(diagnostic.channel,
        (channelAnchorExcluded.get(diagnostic.channel) ?? 0) + (diagnostic.anchorExcludedCount ?? 0));
    }
  }

  const byChannel: ChannelRecallMetric[] = CHANNELS.map((channel) => {
    let retrievedRelevantCount = 0;
    let preQuotaRetrievedRelevantCount = 0;
    let postQuotaRetrievedRelevantCount = 0;
    let quotaDroppedRelevantCount = 0;
    let globalCapDroppedRelevantCount = 0;
    for (const judgement of input.judgements) {
      const relevant = new Set(judgement.relevantCanonicalIds);
      const sets = channelCandidateSets(judgement.retrieval, channel);
      const finalCandidates = new Set(judgement.retrieval.candidates
        .filter(candidate => candidate.contributions.some(item => item.channel === channel))
        .map(candidate => candidate.canonicalId));
      for (const id of relevant) {
        if (sets.preQuota.has(id)) preQuotaRetrievedRelevantCount += 1;
        if (sets.postQuota.has(id)) postQuotaRetrievedRelevantCount += 1;
        if (finalCandidates.has(id)) retrievedRelevantCount += 1;
      }
      quotaDroppedRelevantCount += Math.max(0,
        [...sets.preQuota].filter(id => relevant.has(id) && !sets.postQuota.has(id)).length,
      );
      globalCapDroppedRelevantCount += Math.max(0,
        [...sets.postQuota].filter(id => relevant.has(id) && !finalCandidates.has(id)).length,
      );
    }
    const exclusiveRelevantCount = channelExclusiveRelevant.get(channel) ?? 0;
    return {
      channel,
      relevantCount: allRelevantCount,
      retrievedRelevantCount,
      recall: ratio(retrievedRelevantCount, allRelevantCount),
      preQuotaRetrievedRelevantCount,
      preQuotaRecall: ratio(preQuotaRetrievedRelevantCount, allRelevantCount),
      postQuotaRetrievedRelevantCount,
      postQuotaRecall: ratio(postQuotaRetrievedRelevantCount, allRelevantCount),
      quotaDroppedRelevantCount,
      globalCapDroppedRelevantCount,
      exclusiveRelevantCount,
      exclusiveRecall: ratio(exclusiveRelevantCount, allRelevantCount),
      returnedCandidateCount: channelReturned.get(channel) ?? 0,
      quotaDroppedCount: channelQuotaDropped.get(channel) ?? 0,
      globalDroppedCount: channelGlobalDropped.get(channel) ?? 0,
      anchorExcludedCount: channelAnchorExcluded.get(channel) ?? 0,
      sourceTruncatedQueryCount: channelSourceTruncated.get(channel) ?? 0,
    };
  });

  const channelPairwiseJaccard: CandidateRecallEvaluationReport["channelPairwiseJaccard"][number][] = [];
  for (let i = 0; i < CHANNELS.length; i += 1) {
    for (let j = i + 1; j < CHANNELS.length; j += 1) {
      const left = CHANNELS[i];
      const right = CHANNELS[j];
      let intersection = 0;
      let union = 0;
      for (const judgement of input.judgements) {
        const a = channelCandidateSets(judgement.retrieval, left).preQuota;
        const b = channelCandidateSets(judgement.retrieval, right).preQuota;
        intersection += [...a].filter((id) => b.has(id)).length;
        union += new Set([...a, ...b]).size;
      }
      channelPairwiseJaccard.push({ left, right, jaccard: ratio(intersection, union) });
    }
  }

  const toRecord = (groups: Map<string, CandidateRecallJudgement[]>) =>
    Object.fromEntries([...groups.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([key, values]) => [key, aggregateRecall(values)]));

  const overall = aggregateRecall(input.judgements);
  return {
    schemaVersion: 1,
    benchmarkId: input.benchmarkId,
    catalogueSnapshotId: input.catalogueSnapshotId,
    catalogueItemCount: input.catalogueItemCount,
    evaluatedQueryCount: input.judgements.length,
    queriesWithRelevantItems: input.judgements.filter((item) => item.relevantCanonicalIds.length > 0).length,
    uniqueRetrievedCatalogueItems: retrievedUnion.size,
    catalogueCoverage: ratio(retrievedUnion.size, input.catalogueItemCount),
    overall,
    byTask: toRecord(taskGroups),
    bySlice: toRecord(sliceGroups),
    byChannel,
    channelPairwiseJaccard,
    notes: [
      "Candidate recall is set-based; retrieval admission order is not a relevance rank.",
      "Channel pre-quota recall measures each channel before its own quota; post-quota recall measures before the global cap; recall measures the final admitted contribution.",
      "Quota-dropped and global-cap-dropped relevant counts are computed from retained channel candidate IDs. sourceTruncatedQueryCount warns when a bounded scan may have omitted further candidates.",
      "Channel exclusive recall and pairwise Jaccard use pre-quota channel sets, accumulated independently within each query.",
      "Query anchor IDs are excluded from all candidate channels and counted separately in anchorExcludedCount.",
      "Catalogue coverage is the union of retrieved IDs across this benchmark divided by the supplied frozen catalogue size.",
      "Results are only as trustworthy as the supplied human relevance judgements and frozen catalogue snapshot.",
    ],
  };
}
