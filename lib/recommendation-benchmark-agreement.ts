import type {
  RecommendationBenchmarkAnnotationSet,
  BenchmarkRelevanceScore,
  BenchmarkConstraintFit,
} from "./recommendation-benchmark-annotations.ts";

export interface AgreementDimension {
  readonly exactAgreementRate: number | null;
  readonly chanceAdjustedKappa: number | null;
}

export interface RecommendationBenchmarkAgreementReport {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly candidateCount: number;
  readonly fullyReviewedCandidateCount: number;
  readonly partiallyReviewedCandidateCount: number;
  readonly unreviewedCandidateCount: number;
  readonly score: AgreementDimension & {
    readonly quadraticWeightedKappa: number | null;
  };
  readonly constraintFit: AgreementDimension & {
    readonly cohensKappa: number | null;
  };
  readonly notes: readonly string[];
}

type Pair<T> = readonly [T, T];

function kappa<T extends string | number>(
  pairs: readonly Pair<T>[],
  categories: readonly T[],
  weight: (left: T, right: T) => number,
): number | null {
  if (!pairs.length) return null;
  const leftCounts = new Map(categories.map(value => [value, 0]));
  const rightCounts = new Map(categories.map(value => [value, 0]));
  let observed = 0;
  for (const [left, right] of pairs) {
    leftCounts.set(left, (leftCounts.get(left) ?? 0) + 1);
    rightCounts.set(right, (rightCounts.get(right) ?? 0) + 1);
    observed += weight(left, right);
  }
  observed /= pairs.length;
  let expected = 0;
  for (const left of categories) for (const right of categories) {
    expected += ((leftCounts.get(left) ?? 0) / pairs.length) *
      ((rightCounts.get(right) ?? 0) / pairs.length) * weight(left, right);
  }
  return Math.abs(1 - expected) < Number.EPSILON ? null : (observed - expected) / (1 - expected);
}

function exactAgreement<T>(pairs: readonly Pair<T>[]): number | null {
  return pairs.length ? pairs.filter(([a,b]) => a === b).length / pairs.length : null;
}

/**
 * Measures agreement between the two independent initial reviewers only.
 * Adjudicated scores are intentionally excluded so disagreement remains visible.
 */
export function evaluateRecommendationBenchmarkAgreement(
  annotations: Pick<RecommendationBenchmarkAnnotationSet, "benchmarkId" | "catalogueSnapshotId" | "candidatePools" | "ratings">,
): RecommendationBenchmarkAgreementReport {
  if (!annotations.benchmarkId.trim() || !annotations.catalogueSnapshotId.trim()) {
    throw new TypeError("Benchmark and catalogue snapshot IDs are required");
  }
  if (!Array.isArray(annotations.candidatePools) || !Array.isArray(annotations.ratings)) {
    throw new TypeError("Candidate pools and ratings must be arrays");
  }
  const pooledPairs = new Set<string>();
  const poolQueryIds = new Set<string>();
  for (const pool of annotations.candidatePools) {
    if (!pool.queryId.trim() || poolQueryIds.has(pool.queryId) || pool.blindReview !== true) {
      throw new TypeError("Candidate pools must have unique query IDs and retain blind-review status");
    }
    poolQueryIds.add(pool.queryId);
    if (!Array.isArray(pool.candidateEntityIds) || new Set(pool.candidateEntityIds).size !== pool.candidateEntityIds.length) {
      throw new TypeError("Candidate IDs must be unique within each review pool");
    }
    for (const candidateId of pool.candidateEntityIds) pooledPairs.add(pool.queryId + "\\u0000" + candidateId);
  }
  const ratingsByPair = new Map<string, typeof annotations.ratings[number][]>();
  for (const rating of annotations.ratings) {
    const key = rating.queryId + "\\u0000" + rating.candidateEntityId;
    if (!pooledPairs.has(key)) throw new TypeError("Rating references a candidate outside its declared review pool");
    const existing = ratingsByPair.get(key) ?? [];
    if (existing.length >= 2) throw new TypeError("A candidate cannot have more than two initial reviewer ratings");
    if (existing.some(item => item.reviewerId === rating.reviewerId)) {
      throw new TypeError("Initial reviewer ratings must come from independent reviewers");
    }
    ratingsByPair.set(key, [...existing, rating]);
  }
  const scorePairs: Pair<BenchmarkRelevanceScore>[] = [];
  const constraintPairs: Pair<BenchmarkConstraintFit>[] = [];
  let fullyReviewedCandidateCount = 0;
  let partiallyReviewedCandidateCount = 0;
  let unreviewedCandidateCount = 0;
  let candidateCount = 0;

  for (const pool of annotations.candidatePools) {
    for (const candidateId of pool.candidateEntityIds) {
      candidateCount += 1;
      const key = `${pool.queryId}\u0000${candidateId}`;
      const ratings = ratingsByPair.get(key) ?? [];
      if (ratings.length > 2) throw new TypeError("A candidate cannot have more than two initial reviewer ratings");
      if (new Set(ratings.map(item => item.reviewerId)).size !== ratings.length) {
        throw new TypeError("Initial reviewer ratings must come from independent reviewers");
      }
      if (ratings.length === 0) { unreviewedCandidateCount += 1; continue; }
      if (ratings.length === 1) { partiallyReviewedCandidateCount += 1; continue; }
      fullyReviewedCandidateCount += 1;
      const ordered = [...ratings].sort((a,b) => a.reviewerId.localeCompare(b.reviewerId));
      scorePairs.push([ordered[0].score, ordered[1].score]);
      constraintPairs.push([ordered[0].constraintFit, ordered[1].constraintFit]);
    }
  }

  const scoreWeight = (a: number,b: number) => 1 - ((a-b)/3) ** 2;
  const nominalWeight = (a: string,b: string) => a === b ? 1 : 0;
  const scoreKappa = kappa(scorePairs,[0,1,2,3],scoreWeight);
  const constraintKappa = kappa(constraintPairs,["pass","fail","unknown"],nominalWeight);

  return {
    schemaVersion:1,
    benchmarkId:annotations.benchmarkId,
    catalogueSnapshotId:annotations.catalogueSnapshotId,
    candidateCount,
    fullyReviewedCandidateCount,
    partiallyReviewedCandidateCount,
    unreviewedCandidateCount,
    score:{
      exactAgreementRate:exactAgreement(scorePairs),
      chanceAdjustedKappa:scoreKappa,
      quadraticWeightedKappa:scoreKappa,
    },
    constraintFit:{
      exactAgreementRate:exactAgreement(constraintPairs),
      chanceAdjustedKappa:constraintKappa,
      cohensKappa:constraintKappa,
    },
    notes:[
      "Agreement uses only the two independent initial ratings; adjudications are excluded.",
      "Quadratic-weighted Cohen's kappa is used for ordinal relevance scores; unweighted Cohen's kappa is used for nominal constraint-fit labels.",
      "Kappa is null when chance-expected agreement is 1 or no candidate has two ratings; inspect exact agreement and category prevalence alongside it.",
      "Agreement is descriptive quality control, not a measure of recommendation relevance or retrieval performance.",
    ],
  };
}
