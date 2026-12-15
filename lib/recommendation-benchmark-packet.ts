import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type {
  CandidateRetrievalChannel,
  CandidateRetrievalResult,
} from "./recommendation-retrieval.ts";
import {
  validateRecommendationBenchmarkAnnotations,
  type BenchmarkPoolingSource,
  type RecommendationBenchmarkAnnotationSet,
  type RecommendationBenchmarkPoolProvenance,
  type RecommendationBenchmarkQuery,
} from "./recommendation-benchmark-annotations.ts";
import { buildBlindRecommendationBenchmarkPool } from "./recommendation-benchmark-pooling.ts";
import { validateAniListBenchmarkSnapshot, type AniListBenchmarkSnapshot } from "./anilist-benchmark-snapshot.ts";

export interface BenchmarkReviewPacketCandidate {
  readonly candidateEntityId: CanonicalAnimeId;
  readonly title: string | null;
  readonly titleVariants: { readonly english: string | null; readonly romaji: string | null; readonly native: string | null };
  readonly format: string | null;
  readonly status: string | null;
  readonly releaseYear: number | null;
  readonly episodes: number | null;
  readonly episodeDurationMinutes: number | null;
  readonly genres: readonly string[] | null;
}
export interface RecommendationBenchmarkReviewerPacket {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly query: RecommendationBenchmarkQuery;
  readonly blindReview: true;
  readonly candidates: readonly BenchmarkReviewPacketCandidate[];
  readonly anchors: readonly BenchmarkReviewPacketCandidate[];
}
export interface RecommendationBenchmarkPrivateSidecar {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly randomSeed: string;
  readonly provenance: readonly RecommendationBenchmarkPoolProvenance[];
  readonly retrievalAudit?: readonly {
    readonly channel: string;
    readonly preQuotaCandidateCount: number;
    readonly postQuotaCandidateCount: number;
    readonly sourceTruncated: boolean;
    readonly quotaDroppedCount: number;
    readonly globalDroppedCount: number;
    readonly anchorExcludedCount: number;
  }[];
  readonly diagnostics: {
    readonly catalogueSize: number;
    readonly uniquePooledCandidateCount: number;
    readonly randomControlCount: number;
    readonly sourceCandidateCounts: Readonly<Partial<Record<BenchmarkPoolingSource, number>>>;
  };
}
export interface CreateRecommendationBenchmarkPacketInput {
  readonly benchmarkId: string;
  readonly createdAt: string;
  readonly query: RecommendationBenchmarkQuery;
  readonly snapshot: AniListBenchmarkSnapshot;
  readonly candidatesBySource: Partial<Record<BenchmarkPoolingSource, readonly CanonicalAnimeId[]>>;
  readonly randomControlCount: number;
  readonly randomSeed: string;
}
export interface CreateRecommendationBenchmarkPacketResult {
  readonly reviewerPacket: RecommendationBenchmarkReviewerPacket;
  readonly annotationTemplate: RecommendationBenchmarkAnnotationSet;
  readonly privateSidecar: RecommendationBenchmarkPrivateSidecar;
}
function candidateDetails(id: CanonicalAnimeId, snapshot: AniListBenchmarkSnapshot): BenchmarkReviewPacketCandidate {
  const item = snapshot.items.find(candidate => candidate.benchmarkEntityId === id);
  if (!item) throw new TypeError("Reviewer packet candidate is absent from the frozen catalogue");
  return {
    candidateEntityId: id,
    title: item.titles.preferred ?? item.titles.english ?? item.titles.romaji ?? item.titles.native,
    titleVariants: { english: item.titles.english, romaji: item.titles.romaji, native: item.titles.native },
    format: item.format,
    status: item.status,
    releaseYear: item.releaseYear,
    episodes: item.episodes,
    episodeDurationMinutes: item.episodeDurationMinutes,
    genres: item.genres,
  };
}

/** Creates a reviewer-safe packet, empty annotation template and restricted provenance sidecar. */
export function createRecommendationBenchmarkReviewPacket(
  input: CreateRecommendationBenchmarkPacketInput,
): CreateRecommendationBenchmarkPacketResult {
  validateAniListBenchmarkSnapshot(input.snapshot);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(input.benchmarkId)) {
    throw new TypeError("Benchmark ID must be a safe 1-64 character identifier");
  }
  const anchorIds = new Set(input.query.anchorEntityIds);
  for (const [source, candidateIds] of Object.entries(input.candidatesBySource)) {
    if (candidateIds?.some(id => anchorIds.has(id))) {
      throw new TypeError(`Candidate source ${source} must not include a query anchor`);
    }
  }
  const poolBuild = buildBlindRecommendationBenchmarkPool({
    queryId: input.query.queryId,
    catalogueEntityIds: input.snapshot.items
      .map(item => item.benchmarkEntityId)
      .filter(id => !anchorIds.has(id)),
    candidatesBySource: input.candidatesBySource,
    randomControlCount: input.randomControlCount,
    randomSeed: input.randomSeed,
  });
  const annotationTemplate: RecommendationBenchmarkAnnotationSet = {
    schemaVersion: 1,
    protocolVersion: "1.0.0",
    benchmarkId: input.benchmarkId,
    catalogueSnapshotId: input.snapshot.snapshotId,
    createdAt: input.createdAt,
    queries: [input.query],
    candidatePools: [poolBuild.pool],
    ratings: [],
    adjudications: [],
  };
  validateRecommendationBenchmarkAnnotations(annotationTemplate, input.snapshot);
  const reviewerPacket: RecommendationBenchmarkReviewerPacket = {
    schemaVersion: 1,
    benchmarkId: input.benchmarkId,
    catalogueSnapshotId: input.snapshot.snapshotId,
    query: input.query,
    blindReview: true,
    candidates: poolBuild.pool.candidateEntityIds.map(id => candidateDetails(id, input.snapshot)),
    anchors: input.query.anchorEntityIds.map(id => candidateDetails(id, input.snapshot)),
  };
  return {
    reviewerPacket,
    annotationTemplate,
    privateSidecar: {
      schemaVersion: 1,
      benchmarkId: input.benchmarkId,
      catalogueSnapshotId: input.snapshot.snapshotId,
      randomSeed: input.randomSeed,
      provenance: poolBuild.provenance,
      diagnostics: poolBuild.diagnostics,
    },
  };
}

export interface CreateRecommendationBenchmarkPacketFromRetrievalInput
  extends Omit<CreateRecommendationBenchmarkPacketInput, "candidatesBySource"> {
  readonly retrieval: CandidateRetrievalResult;
  readonly baselinePopularIds?: readonly CanonicalAnimeId[];
  readonly editorialControlIds?: readonly CanonicalAnimeId[];
}

/**
 * Converts the retrieval system's pre-quota channel outputs into a blinded
 * review packet. Final global-cap candidates alone are insufficient for recall
 * evaluation, so the full observed per-channel sets are pooled instead.
 */
export function createRecommendationBenchmarkReviewPacketFromRetrieval(
  input: CreateRecommendationBenchmarkPacketFromRetrievalInput,
): CreateRecommendationBenchmarkPacketResult {
  if (input.retrieval.schemaVersion !== 1) {
    throw new TypeError("Unsupported candidate retrieval result schema");
  }
  if (input.retrieval.diagnostics.task !== input.query.task) {
    throw new TypeError("Benchmark query task must match the retrieval task");
  }
  const bySource: Partial<Record<BenchmarkPoolingSource, readonly CanonicalAnimeId[]>> = {
    "baseline-popular": input.baselinePopularIds ?? [],
    "editorial-control": input.editorialControlIds ?? [],
  };
  const audit: NonNullable<RecommendationBenchmarkPrivateSidecar["retrievalAudit"]>[number][] = [];
  if (input.retrieval.channelCandidates) {
    const seenChannels = new Set<CandidateRetrievalChannel>();
    for (const channel of input.retrieval.channelCandidates) {
      if (seenChannels.has(channel.channel)) {
        throw new TypeError("Retrieval channel candidate sets must be unique");
      }
      seenChannels.add(channel.channel);
      if (new Set(channel.candidateIds).size !== channel.candidateIds.length ||
          new Set(channel.postQuotaCandidateIds).size !== channel.postQuotaCandidateIds.length ||
          channel.postQuotaCandidateIds.some(id => !channel.candidateIds.includes(id))) {
        throw new TypeError("Retrieval channel candidate stages must be unique and nested");
      }
      bySource[channel.channel] = channel.candidateIds;
      const diagnostic = input.retrieval.diagnostics.channels.find(item => item.channel === channel.channel);
      audit.push({
        channel: channel.channel,
        preQuotaCandidateCount: channel.candidateIds.length,
        postQuotaCandidateCount: channel.postQuotaCandidateIds.length,
        sourceTruncated: channel.sourceTruncated,
        quotaDroppedCount: diagnostic?.quotaDroppedCount ?? Math.max(0, channel.candidateIds.length - channel.postQuotaCandidateIds.length),
        globalDroppedCount: diagnostic?.globalDroppedCount ?? 0,
        anchorExcludedCount: diagnostic?.anchorExcludedCount ?? 0,
      });
    }
  } else {
    const byChannel = new Map<string, Set<CanonicalAnimeId>>();
    for (const candidate of input.retrieval.candidates) {
      for (const contribution of candidate.contributions) {
        const ids = byChannel.get(contribution.channel) ?? new Set<CanonicalAnimeId>();
        ids.add(candidate.canonicalId);
        byChannel.set(contribution.channel, ids);
      }
    }
    for (const [channel, ids] of byChannel) {
      bySource[channel as CandidateRetrievalChannel] = [...ids];
      audit.push({
        channel,
        preQuotaCandidateCount: ids.size,
        postQuotaCandidateCount: ids.size,
        sourceTruncated: input.retrieval.diagnostics.channels.find(item => item.channel === channel)?.sourceTruncated ?? false,
        quotaDroppedCount: input.retrieval.diagnostics.channels.find(item => item.channel === channel)?.quotaDroppedCount ?? 0,
        globalDroppedCount: input.retrieval.diagnostics.channels.find(item => item.channel === channel)?.globalDroppedCount ?? 0,
        anchorExcludedCount: input.retrieval.diagnostics.channels.find(item => item.channel === channel)?.anchorExcludedCount ?? 0,
      });
    }
  }
  const packet = createRecommendationBenchmarkReviewPacket({
    benchmarkId: input.benchmarkId,
    createdAt: input.createdAt,
    query: input.query,
    snapshot: input.snapshot,
    candidatesBySource: bySource,
    randomControlCount: input.randomControlCount,
    randomSeed: input.randomSeed,
  });
  return {
    ...packet,
    privateSidecar: {
      ...packet.privateSidecar,
      retrievalAudit: audit.sort((a,b) => a.channel.localeCompare(b.channel)),
    },
  };
}
