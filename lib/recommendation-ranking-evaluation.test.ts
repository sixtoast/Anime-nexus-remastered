import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { CompiledBenchmarkRelevance } from "./recommendation-benchmark-annotations.ts";
import {
  evaluateRecommendationRanking,
  type RecommendationRankingOutput,
} from "./recommendation-ranking-evaluation.ts";

const a = createCanonicalAnimeId("01JRANK000001");
const b = createCanonicalAnimeId("01JRANK000002");
const c = createCanonicalAnimeId("01JRANK000003");
const d = createCanonicalAnimeId("01JRANK000004");
const e = createCanonicalAnimeId("01JRANK000005");
const f = createCanonicalAnimeId("01JRANK000006");

function compiled(overrides: Partial<CompiledBenchmarkRelevance> = {}): CompiledBenchmarkRelevance {
  return {
    schemaVersion: 1,
    benchmarkId: "graded-ranking-v1",
    catalogueSnapshotId: "snapshot-ranking-v1",
    compiledAt: "2026-12-13T13:00:00.000Z",
    queries: [{
      queryId: "mood-query",
      task: "mood",
      relevantCanonicalIds: [a, b],
      sliceLabels: ["mood", "romance"],
      reviewedCandidateCount: 5,
      unresolvedConstraintCount: 1,
      ineligibleCandidateCount: 1,
      nonRelevantCandidateCount: 1,
      gradedJudgements: [
        { candidateEntityId: a, score: 3, constraintFit: "pass", adjudicated: false },
        { candidateEntityId: b, score: 2, constraintFit: "pass", adjudicated: true },
        { candidateEntityId: c, score: 1, constraintFit: "pass", adjudicated: false },
        { candidateEntityId: d, score: 3, constraintFit: "fail", adjudicated: false },
        { candidateEntityId: e, score: 2, constraintFit: "unknown", adjudicated: false },
      ],
    }],
    totals: {
      pooledCandidateCount: 5,
      relevantCandidateCount: 2,
      unresolvedConstraintCount: 1,
      ineligibleCandidateCount: 1,
      nonRelevantCandidateCount: 1,
    },
    ...overrides,
  };
}

function recommendation(overrides: Partial<RecommendationRankingOutput> = {}): RecommendationRankingOutput {
  return {
    request: { task: "mood" },
    assessments: [
      { candidateId: b, preOptimisationRank: 1 },
      { candidateId: c, preOptimisationRank: 2 },
      { candidateId: a, preOptimisationRank: 3 },
      { candidateId: d, preOptimisationRank: 4 },
      { candidateId: e, preOptimisationRank: 5 },
      { candidateId: f, preOptimisationRank: 6 },
    ],
    list: {
      selected: [
        { candidateId: b, position: 0 },
        { candidateId: a, position: 1 },
        { candidateId: f, position: 2 },
        { candidateId: d, position: 3 },
        { candidateId: e, position: 4 },
      ],
    },
    ...overrides,
  };
}

describe("graded recommendation ranking evaluation", () => {
  it("evaluates raw relevance order and final diversified list separately", () => {
    const report = evaluateRecommendationRanking({
      compiled: compiled(),
      recommendations: [{ queryId: "mood-query", recommendation: recommendation() }],
      cutoffs: [3, 5],
    });
    const raw = report.relevanceRank.overall[0];
    const final = report.finalList.overall[0];
    assert.equal(raw.cutoff, 3);
    assert.equal(raw.macroPrecisionAtK, 2 / 3);
    assert.equal(raw.macroRecallAtK, 1);
    assert.equal(raw.macroMrrAtK, 1);
    assert.ok(raw.macroNdcgAtK !== null && raw.macroNdcgAtK > 0.7 && raw.macroNdcgAtK < 0.8);
    assert.equal(final.macroPrecisionAtK, 2 / 3);
    assert.equal(final.macroRecallAtK, 1);
    assert.equal(final.macroJudgementCoverage, 2 / 3);
    assert.equal(final.meanUnjudgedCount, 1);
    assert.equal(report.finalList.overall[1].meanUnknownConstraintCount, 1);
    assert.equal(report.finalList.overall[1].meanIneligibleCount, 1);
    assert.equal(report.relevanceRank.byTask.mood.length, 2);
    assert.deepEqual(report.relevanceRank.bySlice.romance.map(item => item.cutoff), [3, 5]);
  });

  it("rejects old binary-only compiled labels until they are recompiled with grades", () => {
    const legacy = compiled();
    const withoutGrades = {
      ...legacy,
      queries: legacy.queries.map(({ gradedJudgements: _graded, ...query }) => query),
    } as CompiledBenchmarkRelevance;
    assert.throws(() => evaluateRecommendationRanking({
      compiled: withoutGrades,
      recommendations: [{ queryId: "mood-query", recommendation: recommendation() }],
    }), /no graded judgements; recompile/i);
  });

  it("rejects mismatched relevance IDs and duplicate ranking positions", () => {
    const inconsistent = compiled({
      queries: [{
        ...compiled().queries[0],
        relevantCanonicalIds: [a],
      }],
    });
    assert.throws(() => evaluateRecommendationRanking({
      compiled: inconsistent,
      recommendations: [{ queryId: "mood-query", recommendation: recommendation() }],
    }), /do not match the compiled graded judgements/);
    assert.throws(() => evaluateRecommendationRanking({
      compiled: compiled(),
      recommendations: [{
        queryId: "mood-query",
        recommendation: recommendation({
          list: { selected: [
            { candidateId: a, position: 0 },
            { candidateId: b, position: 0 },
          ] },
        }),
      }],
    }), /Final list positions must be contiguous/);
  });

  it("returns null recall and MRR without score-2+ candidates while retaining weak graded nDCG", () => {
    const noRelevant = compiled({
      queries: [{
        ...compiled().queries[0],
        relevantCanonicalIds: [],
        gradedJudgements: compiled().queries[0].gradedJudgements!.map(item => ({
          ...item, score: 1 as const, constraintFit: "pass" as const,
        })),
        unresolvedConstraintCount: 0,
        ineligibleCandidateCount: 0,
        nonRelevantCandidateCount: 5,
      }],
    });
    const report = evaluateRecommendationRanking({
      compiled: noRelevant,
      recommendations: [{ queryId: "mood-query", recommendation: recommendation() }],
      cutoffs: [3],
    });
    assert.equal(report.relevanceRank.overall[0].macroRecallAtK, null);
    assert.equal(report.relevanceRank.overall[0].macroMrrAtK, null);
    assert.equal(report.relevanceRank.overall[0].macroNdcgAtK, 1);
  });
});
