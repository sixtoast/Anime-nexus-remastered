import { createHash } from "node:crypto";

export interface FocusedReviewerCandidate {
  readonly candidateEntityId: string;
  readonly title: string;
  readonly titleVariants: {
    readonly english: string | null;
    readonly romaji: string | null;
    readonly native: string | null;
  };
  readonly format: string | null;
  readonly status: string | null;
  readonly releaseYear: number | null;
  readonly episodes: number | null;
  readonly episodeDurationMinutes: number | null;
  readonly genres: readonly string[];
}

export interface FocusedReviewerPool {
  readonly schemaVersion: 1;
  readonly diagnosticOnly: true;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly query: {
    readonly queryId: string;
    readonly task: string;
    readonly intentText: string;
    readonly sliceLabels: readonly string[];
    readonly asOfDate: string;
    readonly anchorEntityIds: readonly string[];
  };
  readonly blindReview: true;
  readonly candidates: readonly FocusedReviewerCandidate[];
  readonly anchors: readonly unknown[];
}

export interface FocusedDiagnosticReviewTemplate {
  readonly schemaVersion: 1;
  readonly diagnosticOnly: true;
  readonly purpose: "focused-diagnostic-only-not-for-recall-metrics";
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly queryId: string;
  readonly intentText: string;
  readonly asOfDate: string;
  readonly candidateRatings: readonly {
    readonly candidateEntityId: string;
    readonly relevanceScore: null;
    readonly hardConstraintFit: null;
    readonly reasonCodes: readonly string[];
    readonly rationale: string;
  }[];
}

interface SourceReviewerPool {
  readonly schemaVersion: number;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly query: FocusedReviewerPool["query"];
  readonly blindReview: boolean;
  readonly candidates: readonly FocusedReviewerCandidate[];
  readonly anchors?: readonly unknown[];
}

interface PrivateDiagnosticReport {
  readonly schemaVersion: number;
  readonly reportVersion: string;
  readonly queryId: string;
  readonly catalogueSnapshotId: string;
  readonly ranking: {
    readonly topCandidates: readonly { readonly candidateId: string }[];
    readonly bottomCandidates: readonly { readonly candidateId: string }[];
    readonly topBottomOverlapIds?: readonly string[];
  };
}

function deterministicOrderKey(seed: string, candidateId: string): string {
  return createHash("sha256").update(`${seed}: ${candidateId}`).digest("hex");
}

function selectReviewerFields(candidate: FocusedReviewerCandidate): FocusedReviewerCandidate {
  return {
    candidateEntityId: candidate.candidateEntityId,
    title: candidate.title,
    titleVariants: {
      english: candidate.titleVariants.english,
      romaji: candidate.titleVariants.romaji,
      native: candidate.titleVariants.native,
    },
    format: candidate.format,
    status: candidate.status,
    releaseYear: candidate.releaseYear,
    episodes: candidate.episodes,
    episodeDurationMinutes: candidate.episodeDurationMinutes,
    genres: [...candidate.genres],
  };
}

/**
 * Creates a blinded 60-title diagnostic review pack from the private raw top/bottom 30.
 * It is deliberately not a representative pool and must never be used for recall metrics.
 * The private report is used only to select IDs; no ranks, scores, evidence spans or provenance
 * are copied into either reviewer-facing output.
 */
export function createFocusedDiagnosticReviewerPack(input: {
  readonly diagnosticReport: PrivateDiagnosticReport;
  readonly sourceReviewerPool: SourceReviewerPool;
}): {
  readonly reviewerPool: FocusedReviewerPool;
  readonly reviewTemplate: FocusedDiagnosticReviewTemplate;
} {
  const { diagnosticReport: report, sourceReviewerPool: source } = input;
  if (report.schemaVersion !== 2 || report.reportVersion !== "fantasy-progression-diagnostic-report-v2") {
    throw new TypeError("Focused reviewer packs require a v2 private diagnostic report");
  }
  if (report.queryId !== source.query.queryId) {
    throw new TypeError("Diagnostic report and reviewer pool query IDs must match");
  }
  if (report.catalogueSnapshotId !== source.catalogueSnapshotId) {
    throw new TypeError("Diagnostic report and reviewer pool snapshot IDs must match");
  }
  if (!source.blindReview) {
    throw new TypeError("Source reviewer pool must already be blinded");
  }
  if (report.ranking.topCandidates.length !== 30 || report.ranking.bottomCandidates.length !== 30) {
    throw new RangeError("Focused diagnostic reviewer packs require exactly 30 raw top and 30 raw bottom candidates");
  }
  if ((report.ranking.topBottomOverlapIds?.length ?? 0) > 0) {
    throw new TypeError("Raw top and bottom candidate sets must not overlap");
  }

  const selectedIds = [
    ...report.ranking.topCandidates.map(candidate => candidate.candidateId),
    ...report.ranking.bottomCandidates.map(candidate => candidate.candidateId),
  ];
  if (new Set(selectedIds).size !== 60) {
    throw new TypeError("Focused diagnostic reviewer pack must contain 60 unique candidates");
  }

  const candidatesById = new Map(source.candidates.map(candidate => [candidate.candidateEntityId, candidate] as const));
  const missingIds = selectedIds.filter(candidateId => !candidatesById.has(candidateId));
  if (missingIds.length > 0) {
    throw new TypeError(`Focused reviewer candidates are missing from the blinded pool: ${missingIds.slice(0, 3).join(", ")}`);
  }

  const seed = `${source.benchmarkId}:${source.query.queryId}:${source.catalogueSnapshotId}:focused-review-v1`;
  const shuffledIds = [...selectedIds].sort((a, b) =>
    deterministicOrderKey(seed, a).localeCompare(deterministicOrderKey(seed, b)),
  );
  const candidates = shuffledIds.map(candidateId => selectReviewerFields(candidatesById.get(candidateId)!));

  const reviewerPool: FocusedReviewerPool = {
    schemaVersion: 1,
    diagnosticOnly: true,
    benchmarkId: source.benchmarkId,
    catalogueSnapshotId: source.catalogueSnapshotId,
    query: source.query,
    blindReview: true,
    candidates,
    anchors: source.anchors ?? [],
  };
  const reviewTemplate: FocusedDiagnosticReviewTemplate = {
    schemaVersion: 1,
    diagnosticOnly: true,
    purpose: "focused-diagnostic-only-not-for-recall-metrics",
    benchmarkId: source.benchmarkId,
    catalogueSnapshotId: source.catalogueSnapshotId,
    queryId: source.query.queryId,
    intentText: source.query.intentText,
    asOfDate: source.query.asOfDate,
    candidateRatings: shuffledIds.map(candidateEntityId => ({
      candidateEntityId,
      relevanceScore: null,
      hardConstraintFit: null,
      reasonCodes: [],
      rationale: "",
    })),
  };

  return { reviewerPool, reviewTemplate };
}
