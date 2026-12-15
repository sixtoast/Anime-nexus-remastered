import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { RecommendationTask } from "./domain/recommendation.ts";
import { validateAniListBenchmarkSnapshot, type AniListBenchmarkSnapshot } from "./anilist-benchmark-snapshot.ts";

export const BENCHMARK_RELEVANCE_REASON_CODES = ["premise-fit","genre-fit","tone-fit","character-dynamics","worldbuilding","pacing-fit","action-fit","romance-fit","comedy-fit","franchise-continuity","format-fit","runtime-fit","novelty-fit","popularity-fit","other"] as const;
export type BenchmarkRelevanceReasonCode = typeof BENCHMARK_RELEVANCE_REASON_CODES[number];
export type BenchmarkConstraintFit = "pass" | "fail" | "unknown";
export type BenchmarkRelevanceScore = 0 | 1 | 2 | 3;

export interface RecommendationBenchmarkQuery {
  readonly queryId: string; readonly task: RecommendationTask; readonly intentText: string;
  readonly asOfDate: string; readonly anchorEntityIds: readonly CanonicalAnimeId[]; readonly sliceLabels: readonly string[];
}
export type BenchmarkPoolingSource = "preference-profile" | "explicit-feature-target" | "item-neighbour" | "lexical" | "relationship-graph" | "baseline-popular" | "catalogue-random" | "editorial-control";
export interface RecommendationBenchmarkCandidatePool {
  readonly queryId: string; readonly candidateEntityIds: readonly CanonicalAnimeId[];
  readonly blindReview: true;
}
export interface RecommendationBenchmarkPoolProvenance {
  readonly queryId: string;
  readonly candidateEntityId: CanonicalAnimeId;
  readonly sources: readonly BenchmarkPoolingSource[];
}

export interface BenchmarkCandidateRating {
  readonly queryId: string; readonly candidateEntityId: CanonicalAnimeId; readonly reviewerId: string;
  readonly score: BenchmarkRelevanceScore; readonly constraintFit: BenchmarkConstraintFit;
  readonly reasonCodes: readonly BenchmarkRelevanceReasonCode[]; readonly reviewedAt: string; readonly rationale?: string;
}
export interface BenchmarkCandidateAdjudication {
  readonly queryId: string; readonly candidateEntityId: CanonicalAnimeId; readonly adjudicatorId: string;
  readonly score: BenchmarkRelevanceScore; readonly constraintFit: BenchmarkConstraintFit;
  readonly reasonCodes: readonly BenchmarkRelevanceReasonCode[]; readonly adjudicatedAt: string; readonly decisionNote: string;
}
export interface RecommendationBenchmarkAnnotationSet {
  readonly schemaVersion: 1; readonly protocolVersion: "1.0.0"; readonly benchmarkId: string;
  readonly catalogueSnapshotId: string; readonly createdAt: string;
  readonly queries: readonly RecommendationBenchmarkQuery[];
  readonly candidatePools: readonly RecommendationBenchmarkCandidatePool[];
  readonly ratings: readonly BenchmarkCandidateRating[];
  readonly adjudications: readonly BenchmarkCandidateAdjudication[];
}
export interface CompiledBenchmarkGradedJudgement {
  readonly candidateEntityId: CanonicalAnimeId;
  readonly score: BenchmarkRelevanceScore;
  readonly constraintFit: BenchmarkConstraintFit;
  readonly adjudicated: boolean;
}
export interface CompiledBenchmarkQueryLabels {
  readonly queryId: string; readonly task: RecommendationTask; readonly relevantCanonicalIds: readonly CanonicalAnimeId[]; readonly sliceLabels: readonly string[];
  /** Original ordinal grades and constraint decisions; optional for older v1 compiled files. */
  readonly gradedJudgements?: readonly CompiledBenchmarkGradedJudgement[];
  readonly reviewedCandidateCount: number; readonly unresolvedConstraintCount: number;
  readonly ineligibleCandidateCount: number; readonly nonRelevantCandidateCount: number;
}
export interface CompiledBenchmarkRelevance {
  readonly schemaVersion: 1; readonly benchmarkId: string; readonly catalogueSnapshotId: string; readonly compiledAt: string;
  readonly queries: readonly CompiledBenchmarkQueryLabels[];
  readonly totals: { readonly pooledCandidateCount: number; readonly relevantCandidateCount: number; readonly unresolvedConstraintCount: number; readonly ineligibleCandidateCount: number; readonly nonRelevantCandidateCount: number };
}
const TASKS: readonly RecommendationTask[] = ["for_you","tonight","similar_to_title","because_you_liked","hidden_gems","franchise_next","mood"];
const REASONS = new Set<string>(BENCHMARK_RELEVANCE_REASON_CODES);
const validTimestamp = (value: string) => Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const pairKey = (queryId: string, candidateId: string) => `${queryId}\u0000${candidateId}`;
function assertUnique(values: readonly string[], message: string): void { if (new Set(values).size !== values.length) throw new TypeError(message); }
function assertReasons(values: readonly BenchmarkRelevanceReasonCode[]): void {
  if (!Array.isArray(values) || !values.length) throw new TypeError("Every rating needs at least one reason code");
  assertUnique(values, "Reason codes must be unique");
  if (values.some(value => !REASONS.has(value))) throw new TypeError("Unknown relevance reason code");
}
export function validateRecommendationBenchmarkAnnotations(annotations: RecommendationBenchmarkAnnotationSet, snapshot: AniListBenchmarkSnapshot, requireComplete = false): void {
  validateAniListBenchmarkSnapshot(snapshot);
  if (annotations.schemaVersion !== 1 || annotations.protocolVersion !== "1.0.0") throw new TypeError("Unsupported benchmark annotation protocol");
  if (!annotations.benchmarkId.trim() || annotations.catalogueSnapshotId !== snapshot.snapshotId) throw new TypeError("Annotation set must reference the supplied frozen catalogue snapshot");
  if (!validTimestamp(annotations.createdAt)) throw new TypeError("Annotation set requires a canonical createdAt timestamp");
  if (Date.parse(annotations.createdAt) < Date.parse(snapshot.capturedAt)) {
    throw new TypeError("Annotation set creation cannot precede the frozen snapshot capture");
  }
  if (!annotations.queries.length) throw new TypeError("At least one benchmark query is required");
  const catalogueIds = new Set(snapshot.items.map(item => item.benchmarkEntityId));
  const queryMap = new Map<string, RecommendationBenchmarkQuery>();
  for (const query of annotations.queries) {
    if (!query.queryId.trim() || queryMap.has(query.queryId)) throw new TypeError("Query IDs must be unique and non-empty");
    if (!TASKS.includes(query.task)) throw new TypeError("Unknown recommendation task in benchmark query");
    if (query.intentText.trim().length < 15 || query.intentText.length > 1_000) throw new TypeError("Query intent must be between 15 and 1,000 characters");
    if (query.asOfDate !== snapshot.asOfDate) throw new TypeError("Query as-of date must match its frozen catalogue snapshot");
    assertUnique(query.anchorEntityIds, "Query anchors must be unique");
    if (query.anchorEntityIds.some(id => !catalogueIds.has(id))) throw new TypeError("Query anchor is absent from the frozen catalogue");
    assertUnique(query.sliceLabels, "Query slice labels must be unique");
    if (query.sliceLabels.some(label => !label.trim())) throw new TypeError("Query slice labels cannot be blank");
    queryMap.set(query.queryId, query);
  }
  const poolMap = new Map<string, RecommendationBenchmarkCandidatePool>();
  for (const pool of annotations.candidatePools) {
    if (!queryMap.has(pool.queryId) || poolMap.has(pool.queryId)) throw new TypeError("Each query must have exactly one candidate pool");
    if (pool.blindReview !== true) throw new TypeError("Candidate source attribution must be hidden from reviewers");
    if (!pool.candidateEntityIds.length) throw new TypeError("Candidate pool cannot be empty");
    assertUnique(pool.candidateEntityIds, "Candidate IDs in a pool must be unique");
    if (pool.candidateEntityIds.some(id => !catalogueIds.has(id))) throw new TypeError("Candidate pool contains an item outside the frozen catalogue");
    poolMap.set(pool.queryId, pool);
  }
  if (poolMap.size !== queryMap.size) throw new TypeError("Every query must have exactly one candidate pool");
  const ratingsByPair = new Map<string, BenchmarkCandidateRating[]>();
  const ratingKeys = new Set<string>();
  for (const rating of annotations.ratings) {
    const pool = poolMap.get(rating.queryId);
    if (!pool || !pool.candidateEntityIds.includes(rating.candidateEntityId)) throw new TypeError("Rating references a candidate outside its query pool");
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.test(rating.reviewerId)) throw new TypeError("Reviewer IDs must be opaque alphanumeric codes");
    if (![0,1,2,3].includes(rating.score)) throw new RangeError("Relevance score must be 0, 1, 2 or 3");
    if (!["pass","fail","unknown"].includes(rating.constraintFit)) throw new TypeError("Unknown hard-constraint fit value");
    assertReasons(rating.reasonCodes);
    if (!validTimestamp(rating.reviewedAt)) throw new TypeError("Rating requires a canonical reviewedAt timestamp");
    if (Date.parse(rating.reviewedAt) < Date.parse(annotations.createdAt)) {
      throw new TypeError("Reviewer ratings cannot precede annotation set creation");
    }
    if (rating.rationale !== undefined && rating.rationale.length > 500) throw new RangeError("Rating rationale must not exceed 500 characters");
    const key = pairKey(rating.queryId, rating.candidateEntityId), uniqueKey = `${key}\u0000${rating.reviewerId}`;
    if (ratingKeys.has(uniqueKey)) throw new TypeError("A reviewer may rate a candidate only once per query");
    ratingKeys.add(uniqueKey); ratingsByPair.set(key, [...(ratingsByPair.get(key) ?? []), rating]);
  }
  const adjudications = new Map<string, BenchmarkCandidateAdjudication>();
  for (const decision of annotations.adjudications) {
    const key = pairKey(decision.queryId, decision.candidateEntityId), pool = poolMap.get(decision.queryId);
    if (!pool || !pool.candidateEntityIds.includes(decision.candidateEntityId) || adjudications.has(key)) throw new TypeError("Adjudication must uniquely reference a candidate in its query pool");
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.test(decision.adjudicatorId) || !validTimestamp(decision.adjudicatedAt)) throw new TypeError("Adjudication requires an opaque reviewer code and canonical timestamp");
    if (Date.parse(decision.adjudicatedAt) < Date.parse(annotations.createdAt)) {
      throw new TypeError("Adjudication cannot precede annotation set creation");
    }
    if ((ratingsByPair.get(key) ?? []).some(rating => rating.reviewerId === decision.adjudicatorId)) throw new TypeError("Adjudicator must be independent of the two initial reviewers");
    const priorRatings = ratingsByPair.get(key) ?? [];
    if (priorRatings.length && Date.parse(decision.adjudicatedAt) < Math.max(...priorRatings.map(rating => Date.parse(rating.reviewedAt)))) {
      throw new TypeError("Adjudication must occur after both initial reviewer ratings");
    }
    if (![0,1,2,3].includes(decision.score)) throw new RangeError("Adjudicated relevance score must be 0, 1, 2 or 3");
    if (!["pass","fail","unknown"].includes(decision.constraintFit)) throw new TypeError("Unknown adjudicated constraint-fit value");
    assertReasons(decision.reasonCodes);
    if (decision.decisionNote.trim().length < 20 || decision.decisionNote.length > 500) throw new TypeError("Adjudication decision note must be 20 to 500 characters");
    adjudications.set(key, decision);
  }
  if (requireComplete) for (const pool of annotations.candidatePools) for (const candidateId of pool.candidateEntityIds) {
    const key = pairKey(pool.queryId, candidateId), ratings = ratingsByPair.get(key) ?? [];
    if (ratings.length !== 2) throw new TypeError("Every pooled candidate needs exactly two independent initial reviewer ratings");
    const disagreement = ratings.some(rating => rating.score !== ratings[0].score || rating.constraintFit !== ratings[0].constraintFit);
    const decision = adjudications.get(key);
    if (disagreement && !decision) throw new TypeError("Disagreement requires an explicit adjudication");
    if (!disagreement && decision) throw new TypeError("Adjudication is only valid when the two initial reviewers disagree");
  }
}
export function compileRecommendationBenchmarkRelevance(input: { readonly annotations: RecommendationBenchmarkAnnotationSet; readonly snapshot: AniListBenchmarkSnapshot; readonly compiledAt: string }): CompiledBenchmarkRelevance {
  validateRecommendationBenchmarkAnnotations(input.annotations, input.snapshot, true);
  if (!validTimestamp(input.compiledAt)) throw new TypeError("compiledAt must be a canonical ISO timestamp");
  const latestDecisionAt = Math.max(
    ...input.annotations.ratings.map(rating => Date.parse(rating.reviewedAt)),
    ...input.annotations.adjudications.map(decision => Date.parse(decision.adjudicatedAt)),
  );
  if (Date.parse(input.compiledAt) < latestDecisionAt) {
    throw new TypeError("compiledAt must not precede the latest reviewer decision");
  }
  const ratingMap = new Map<string, BenchmarkCandidateRating[]>();
  for (const rating of input.annotations.ratings) { const key=pairKey(rating.queryId,rating.candidateEntityId); ratingMap.set(key,[...(ratingMap.get(key)??[]),rating]); }
  const adjudicationMap = new Map(input.annotations.adjudications.map(item => [pairKey(item.queryId,item.candidateEntityId),item]));
  let pooledCandidateCount=0,relevantCandidateCount=0,unresolvedConstraintCount=0,ineligibleCandidateCount=0,nonRelevantCandidateCount=0;
  const queries = input.annotations.queries.map(query => {
    const pool=input.annotations.candidatePools.find(item=>item.queryId===query.queryId)!;
    const relevantCanonicalIds:CanonicalAnimeId[]=[];
    const gradedJudgements:CompiledBenchmarkGradedJudgement[]=[];
    let unresolved=0,ineligible=0,nonRelevant=0;
    for(const candidateId of pool.candidateEntityIds){
      pooledCandidateCount+=1;
      const key=pairKey(query.queryId,candidateId), ratings=ratingMap.get(key)!;
      const adjudication=adjudicationMap.get(key);
      const score=adjudication?.score??ratings[0].score;
      const fit=adjudication?.constraintFit??ratings[0].constraintFit;
      gradedJudgements.push({candidateEntityId:candidateId,score,constraintFit:fit,adjudicated:adjudication!==undefined});
      if(fit==="unknown"){unresolved+=1;continue;}
      if(fit==="fail"){ineligible+=1;continue;}
      if(score>=2)relevantCanonicalIds.push(candidateId); else nonRelevant+=1;
    }
    relevantCandidateCount+=relevantCanonicalIds.length; unresolvedConstraintCount+=unresolved; ineligibleCandidateCount+=ineligible; nonRelevantCandidateCount+=nonRelevant;
    return {queryId:query.queryId,task:query.task,relevantCanonicalIds,sliceLabels:[...query.sliceLabels],gradedJudgements,
      reviewedCandidateCount:pool.candidateEntityIds.length,unresolvedConstraintCount:unresolved,
      ineligibleCandidateCount:ineligible,nonRelevantCandidateCount:nonRelevant};
  });
  return {schemaVersion:1,benchmarkId:input.annotations.benchmarkId,catalogueSnapshotId:input.annotations.catalogueSnapshotId,compiledAt:input.compiledAt,queries,
    totals:{pooledCandidateCount,relevantCandidateCount,unresolvedConstraintCount,ineligibleCandidateCount,nonRelevantCandidateCount}};
}
