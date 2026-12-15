import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { RecommendationTask } from "./domain/recommendation.ts";
import type { CompiledBenchmarkGradedJudgement, CompiledBenchmarkRelevance } from "./recommendation-benchmark-annotations.ts";

export interface RecommendationRankingOutput {
  readonly request: { readonly task: RecommendationTask };
  readonly assessments: readonly {
    readonly candidateId: CanonicalAnimeId;
    readonly preOptimisationRank: number;
  }[];
  readonly list: {
    readonly selected: readonly {
      readonly candidateId: CanonicalAnimeId;
      readonly position: number;
    }[];
  };
}

export interface RecommendationRankingMetricAtCutoff {
  readonly cutoff: number;
  readonly returnedCount: number;
  readonly relevantCount: number;
  readonly relevantHits: number;
  readonly precisionAtK: number;
  readonly recallAtK: number | null;
  readonly mrrAtK: number | null;
  readonly ndcgAtK: number | null;
  readonly judgementCoverage: number | null;
  readonly constraintPassCoverage: number | null;
  readonly unjudgedCount: number;
  readonly unknownConstraintCount: number;
  readonly ineligibleCount: number;
}

export interface RecommendationRankingAggregate {
  readonly cutoff: number;
  readonly queryCount: number;
  readonly queriesWithRelevantLabels: number;
  readonly macroPrecisionAtK: number;
  readonly macroRecallAtK: number | null;
  readonly macroMrrAtK: number | null;
  readonly macroNdcgAtK: number | null;
  readonly macroJudgementCoverage: number | null;
  readonly macroConstraintPassCoverage: number | null;
  readonly meanUnjudgedCount: number;
  readonly meanUnknownConstraintCount: number;
  readonly meanIneligibleCount: number;
}

export interface RecommendationRankingQueryReport {
  readonly queryId: string;
  readonly task: RecommendationTask;
  readonly sliceLabels: readonly string[];
  readonly relevanceRank: readonly RecommendationRankingMetricAtCutoff[];
  readonly finalList: readonly RecommendationRankingMetricAtCutoff[];
}

export interface RecommendationRankingEvaluationReport {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly evaluatedQueryCount: number;
  readonly cutoffs: readonly number[];
  readonly relevanceRank: {
    readonly overall: readonly RecommendationRankingAggregate[];
    readonly byTask: Readonly<Record<string, readonly RecommendationRankingAggregate[]>>;
    readonly bySlice: Readonly<Record<string, readonly RecommendationRankingAggregate[]>>;
  };
  readonly finalList: {
    readonly overall: readonly RecommendationRankingAggregate[];
    readonly byTask: Readonly<Record<string, readonly RecommendationRankingAggregate[]>>;
    readonly bySlice: Readonly<Record<string, readonly RecommendationRankingAggregate[]>>;
  };
  readonly perQuery: readonly RecommendationRankingQueryReport[];
  readonly notes: readonly string[];
}

export interface RecommendationRankingEvaluationInput {
  readonly compiled: CompiledBenchmarkRelevance;
  readonly recommendations: readonly {
    readonly queryId: string;
    readonly recommendation: RecommendationRankingOutput;
  }[];
  readonly cutoffs?: readonly number[];
}

interface PreparedQuery {
  readonly queryId: string;
  readonly task: RecommendationTask;
  readonly sliceLabels: readonly string[];
  readonly judgements: ReadonlyMap<CanonicalAnimeId, CompiledBenchmarkGradedJudgement>;
  readonly relevantCount: number;
  readonly relevanceRank: readonly CanonicalAnimeId[];
  readonly finalList: readonly CanonicalAnimeId[];
}

const DEFAULT_CUTOFFS = [5, 10, 20] as const;
const TASKS: readonly RecommendationTask[] = [
  "for_you", "tonight", "similar_to_title", "because_you_liked", "hidden_gems", "franchise_next", "mood",
];
const ratio = (numerator: number, denominator: number): number | null =>
  denominator === 0 ? null : numerator / denominator;
const mean = (values: readonly (number | null)[]): number | null => {
  const present = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return present.length ? present.reduce((sum, value) => sum + value, 0) / present.length : null;
};
const sameIds = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && new Set([...left, ...right]).size === left.length &&
  [...left].every(id => right.includes(id));

function validateCompiledLabels(compiled: CompiledBenchmarkRelevance): void {
  if (compiled.schemaVersion !== 1 || !compiled.benchmarkId.trim() || !compiled.catalogueSnapshotId.trim()) {
    throw new TypeError("Unsupported or incomplete compiled benchmark relevance");
  }
  if (!Array.isArray(compiled.queries) || !compiled.queries.length) {
    throw new TypeError("Compiled benchmark must contain at least one query");
  }
  const queryIds = new Set<string>();
  for (const query of compiled.queries) {
    if (!query.queryId.trim() || queryIds.has(query.queryId) || !TASKS.includes(query.task)) {
      throw new TypeError("Compiled benchmark query IDs and tasks must be valid and unique");
    }
    queryIds.add(query.queryId);
    if (!Array.isArray(query.gradedJudgements)) {
      throw new TypeError(`Query ${query.queryId} has no graded judgements; recompile its annotation set`);
    }
    const gradedJudgements = query.gradedJudgements as readonly CompiledBenchmarkGradedJudgement[];
    const judgedIds = new Set<CanonicalAnimeId>();
    for (const judgement of gradedJudgements) {
      if (judgedIds.has(judgement.candidateEntityId)) throw new TypeError("Graded judgement candidate IDs must be unique");
      judgedIds.add(judgement.candidateEntityId);
      if (![0, 1, 2, 3].includes(judgement.score) ||
          !["pass", "fail", "unknown"].includes(judgement.constraintFit) ||
          typeof judgement.adjudicated !== "boolean") {
        throw new TypeError("Compiled graded judgement is malformed");
      }
    }
    if (query.reviewedCandidateCount !== gradedJudgements.length) {
      throw new TypeError("Graded judgement count must match the reviewed candidate count");
    }
    const expectedRelevant = gradedJudgements
      .filter(item => item.constraintFit === "pass" && item.score >= 2)
      .map(item => item.candidateEntityId);
    if (!sameIds(query.relevantCanonicalIds, expectedRelevant)) {
      throw new TypeError("Binary relevant IDs do not match the compiled graded judgements");
    }
  }
}

function validateRecommendation(queryId: string, task: RecommendationTask, recommendation: RecommendationRankingOutput): void {
  if (recommendation.request.task !== task) {
    throw new TypeError(`Recommendation task does not match compiled query ${queryId}`);
  }
  const assessmentIds = new Set<CanonicalAnimeId>();
  const ranks = new Set<number>();
  for (const item of recommendation.assessments) {
    if (assessmentIds.has(item.candidateId)) throw new TypeError("Recommendation assessments contain duplicate candidate IDs");
    if (!Number.isInteger(item.preOptimisationRank) || item.preOptimisationRank < 1 ||
        ranks.has(item.preOptimisationRank)) {
      throw new TypeError("Pre-optimisation ranks must be unique positive integers");
    }
    assessmentIds.add(item.candidateId);
    ranks.add(item.preOptimisationRank);
  }
  if (ranks.size !== recommendation.assessments.length ||
      [...ranks].some(rank => rank > recommendation.assessments.length)) {
    throw new TypeError("Pre-optimisation ranks must form a contiguous sequence starting at one");
  }
  const positions = new Set<number>();
  const selectedIds = new Set<CanonicalAnimeId>();
  for (const item of recommendation.list.selected) {
    if (!Number.isInteger(item.position) || item.position < 0 || positions.has(item.position) ||
        selectedIds.has(item.candidateId) || !assessmentIds.has(item.candidateId)) {
      throw new TypeError("Final list positions must be contiguous and selected candidates must be unique assessed items");
    }
    positions.add(item.position);
    selectedIds.add(item.candidateId);
  }
  if ([...positions].some(position => position >= recommendation.list.selected.length)) {
    throw new TypeError("Final list positions must be contiguous and zero-based");
  }
}

function metricsAtCutoff(
  rankedIds: readonly CanonicalAnimeId[],
  judgements: ReadonlyMap<CanonicalAnimeId, CompiledBenchmarkGradedJudgement>,
  relevantCount: number,
  cutoff: number,
): RecommendationRankingMetricAtCutoff {
  const top = rankedIds.slice(0, cutoff);
  let relevantHits = 0, judgedCount = 0, passCount = 0;
  let unjudgedCount = 0, unknownConstraintCount = 0, ineligibleCount = 0;
  let firstRelevantRank: number | null = null;
  let dcg = 0;
  top.forEach((id, index) => {
    const judgement = judgements.get(id);
    if (!judgement) {
      unjudgedCount += 1;
      return;
    }
    judgedCount += 1;
    if (judgement.constraintFit === "unknown") {
      unknownConstraintCount += 1;
      return;
    }
    if (judgement.constraintFit === "fail") {
      ineligibleCount += 1;
      return;
    }
    passCount += 1;
    if (judgement.score >= 2) {
      relevantHits += 1;
      if (firstRelevantRank === null) firstRelevantRank = index + 1;
    }
    const gain = (2 ** judgement.score) - 1;
    dcg += gain / Math.log2(index + 2);
  });
  const idealGains = [...judgements.values()]
    .filter(item => item.constraintFit === "pass")
    .sort((left, right) => right.score - left.score ||
      left.candidateEntityId.localeCompare(right.candidateEntityId))
    .slice(0, cutoff)
    .map(item => (2 ** item.score) - 1);
  const idealDcg = idealGains.reduce((sum, gain, index) =>
    sum + gain / Math.log2(index + 2), 0);
  return {
    cutoff,
    returnedCount: top.length,
    relevantCount,
    relevantHits,
    precisionAtK: relevantHits / cutoff,
    recallAtK: ratio(relevantHits, relevantCount),
    mrrAtK: relevantCount === 0 ? null : firstRelevantRank === null ? 0 : 1 / firstRelevantRank,
    ndcgAtK: idealDcg === 0 ? null : dcg / idealDcg,
    judgementCoverage: ratio(judgedCount, top.length),
    constraintPassCoverage: ratio(passCount, top.length),
    unjudgedCount,
    unknownConstraintCount,
    ineligibleCount,
  };
}

function aggregate(
  rows: readonly { readonly metrics: readonly RecommendationRankingMetricAtCutoff[] }[],
  cutoffs: readonly number[],
): readonly RecommendationRankingAggregate[] {
  return cutoffs.map(cutoff => {
    const metrics = rows.map(row => row.metrics.find(item => item.cutoff === cutoff)!);
    return {
      cutoff,
      queryCount: metrics.length,
      queriesWithRelevantLabels: metrics.filter(item => item.relevantCount > 0).length,
      macroPrecisionAtK: mean(metrics.map(item => item.precisionAtK)) ?? 0,
      macroRecallAtK: mean(metrics.map(item => item.recallAtK)),
      macroMrrAtK: mean(metrics.map(item => item.mrrAtK)),
      macroNdcgAtK: mean(metrics.map(item => item.ndcgAtK)),
      macroJudgementCoverage: mean(metrics.map(item => item.judgementCoverage)),
      macroConstraintPassCoverage: mean(metrics.map(item => item.constraintPassCoverage)),
      meanUnjudgedCount: mean(metrics.map(item => item.unjudgedCount)) ?? 0,
      meanUnknownConstraintCount: mean(metrics.map(item => item.unknownConstraintCount)) ?? 0,
      meanIneligibleCount: mean(metrics.map(item => item.ineligibleCount)) ?? 0,
    };
  });
}

function groupAggregates(
  rows: readonly {
    readonly task: RecommendationTask;
    readonly sliceLabels: readonly string[];
    readonly metrics: readonly RecommendationRankingMetricAtCutoff[];
  }[],
  cutoffs: readonly number[],
  key: "task" | "slice",
): Readonly<Record<string, readonly RecommendationRankingAggregate[]>> {
  const groups = new Map<string, typeof rows[number][]>();
  for (const row of rows) {
    const keys = key === "task" ? [row.task] : row.sliceLabels;
    for (const value of keys) groups.set(value, [...(groups.get(value) ?? []), row]);
  }
  return Object.fromEntries([...groups.entries()].sort(([left], [right]) => left.localeCompare(right))
    .map(([name, values]) => [name, aggregate(values, cutoffs)]));
}

export function evaluateRecommendationRanking(
  input: RecommendationRankingEvaluationInput,
): RecommendationRankingEvaluationReport {
  validateCompiledLabels(input.compiled);
  const cutoffs = [...(input.cutoffs ?? DEFAULT_CUTOFFS)];
  if (!cutoffs.length || cutoffs.some(value => !Number.isInteger(value) || value < 1 || value > 100) ||
      new Set(cutoffs).size !== cutoffs.length) {
    throw new RangeError("Ranking cutoffs must be unique integers from 1 to 100");
  }
  if (!Array.isArray(input.recommendations) || input.recommendations.length !== input.compiled.queries.length) {
    throw new TypeError("A recommendation result is required for every compiled benchmark query");
  }
  const recommendationByQuery = new Map(input.recommendations.map(item => [item.queryId, item.recommendation] as const));
  if (recommendationByQuery.size !== input.recommendations.length) {
    throw new TypeError("Recommendation query IDs must be unique");
  }
  const prepared: PreparedQuery[] = input.compiled.queries.map(query => {
    const recommendation = recommendationByQuery.get(query.queryId);
    if (!recommendation) throw new TypeError(`Missing recommendation result for query ${query.queryId}`);
    validateRecommendation(query.queryId, query.task, recommendation);
    const judgements = new Map(query.gradedJudgements!.map(item => [item.candidateEntityId, item] as const));
    return {
      queryId: query.queryId,
      task: query.task,
      sliceLabels: [...query.sliceLabels],
      judgements,
      relevantCount: query.relevantCanonicalIds.length,
      relevanceRank: [...recommendation.assessments]
        .sort((left, right) => left.preOptimisationRank - right.preOptimisationRank)
        .map(item => item.candidateId),
      finalList: [...recommendation.list.selected]
        .sort((left, right) => left.position - right.position)
        .map(item => item.candidateId),
    };
  });

  const perQuery = prepared.map(query => ({
    queryId: query.queryId,
    task: query.task,
    sliceLabels: query.sliceLabels,
    relevanceRank: cutoffs.map(cutoff => metricsAtCutoff(query.relevanceRank, query.judgements, query.relevantCount, cutoff)),
    finalList: cutoffs.map(cutoff => metricsAtCutoff(query.finalList, query.judgements, query.relevantCount, cutoff)),
  }));
  const relevanceRows = perQuery.map((row, index) => ({
    task: row.task, sliceLabels: row.sliceLabels, metrics: row.relevanceRank,
  }));
  const finalRows = perQuery.map((row, index) => ({
    task: row.task, sliceLabels: row.sliceLabels, metrics: row.finalList,
  }));
  return {
    schemaVersion: 1,
    benchmarkId: input.compiled.benchmarkId,
    catalogueSnapshotId: input.compiled.catalogueSnapshotId,
    evaluatedQueryCount: perQuery.length,
    cutoffs,
    relevanceRank: {
      overall: aggregate(relevanceRows, cutoffs),
      byTask: groupAggregates(relevanceRows, cutoffs, "task"),
      bySlice: groupAggregates(relevanceRows, cutoffs, "slice"),
    },
    finalList: {
      overall: aggregate(finalRows, cutoffs),
      byTask: groupAggregates(finalRows, cutoffs, "task"),
      bySlice: groupAggregates(finalRows, cutoffs, "slice"),
    },
    perQuery,
    notes: [
      "Relevance-rank metrics use pre-optimisation ranks; final-list metrics use the actual MMR/list positions.",
      "nDCG uses graded 0–3 human scores with gain 2^score−1. Only constraint-fit pass judgements contribute gain or relevance.",
      "Constraint-fit fail and unknown candidates are counted separately and never count as relevant.",
      "Unjudged candidates receive zero gain only for metric computation, not a negative human label; judgement coverage must be read alongside ranking metrics.",
      "Precision@K divides by K even when fewer than K candidates are returned. Recall, MRR and nDCG are null when the query has no positive judged candidates (or no ideal DCG for nDCG).",
      "Metrics are valid only for the exact frozen benchmark pool and compiled adjudicated labels; do not compare runs with different pools or label versions.",
    ],
  };
}
