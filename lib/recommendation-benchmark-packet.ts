import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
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
  readonly releaseYear: number | null;
  readonly episodes: number | null;
  readonly episodeDurationMinutes: number | null;
  readonly genres: readonly string[] | null;
  readonly sourceUrl: string;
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
    releaseYear: item.releaseYear,
    episodes: item.episodes,
    episodeDurationMinutes: item.episodeDurationMinutes,
    genres: item.genres,
    sourceUrl: item.sourceUrl,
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
  const poolBuild = buildBlindRecommendationBenchmarkPool({
    queryId: input.query.queryId,
    catalogueEntityIds: input.snapshot.items.map(item => item.benchmarkEntityId),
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
