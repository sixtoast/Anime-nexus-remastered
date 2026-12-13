import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { CandidateRetrievalResult } from "./recommendation-retrieval.ts";
import { evaluateCandidateRecall } from "./candidate-recall-evaluation.ts";

const a = createCanonicalAnimeId("01JREVAL0001");
const b = createCanonicalAnimeId("01JREVAL0002");
const c = createCanonicalAnimeId("01JREVAL0003");
const d = createCanonicalAnimeId("01JREVAL0004");

function result(
  task: CandidateRetrievalResult["diagnostics"]["task"],
  candidates: CandidateRetrievalResult["candidates"],
  channels: CandidateRetrievalResult["diagnostics"]["channels"] = [],
  channelCandidates?: NonNullable<CandidateRetrievalResult["channelCandidates"]>,
): CandidateRetrievalResult {
  return {
    schemaVersion: 1,
    candidates,
    ...(channelCandidates ? { channelCandidates } : {}),
    diagnostics: {
      task, requestedLimit: 10, maximumCandidates: 300,
      candidateCount: candidates.length, uniqueCandidateCount: candidates.length,
      duplicateChannelContributions: 0, globallyTruncated: false, channels,
    },
  };
}

function candidate(id: typeof a, channel: "lexical" | "item-neighbour" | "relationship-graph", channelCount = 1) {
  const channels = channelCount === 1 ? [channel] : [channel, "preference-profile" as const];
  return {
    canonicalId: id, retrievalOrder: 0, channelCount: channels.length,
    contributions: channels.map((item) => ({ channel: item, evidenceRefs: [] })),
    evidenceRefs: [],
  };
}

describe("candidate recall evaluation", () => {
  it("measures set recall and per-task/per-slice recall without treating admission order as rank", () => {
    const report = evaluateCandidateRecall({
      schemaVersion: 1, benchmarkId: "contract-fixture-v1",
      catalogueSnapshotId: "catalogue-snapshot-test", catalogueItemCount: 10,
      judgements: [{
        queryId: "mood-romance",
        relevantCanonicalIds: [a, b],
        sliceLabels: ["multi-interest"],
        retrieval: result("mood", [candidate(a, "lexical"), candidate(c, "item-neighbour")]),
      }, {
        queryId: "franchise",
        relevantCanonicalIds: [d],
        sliceLabels: ["franchise"],
        retrieval: result("franchise_next", [candidate(d, "relationship-graph")]),
      }],
    });

    assert.equal(report.overall.relevantCount, 3);
    assert.equal(report.overall.retrievedRelevantCount, 2);
    assert.equal(report.overall.recall, 2 / 3);
    assert.equal(report.byTask.mood.recall, 0.5);
    assert.equal(report.byTask.franchise_next.recall, 1);
    assert.equal(report.bySlice["multi-interest"].recall, 0.5);
    assert.equal(report.uniqueRetrievedCatalogueItems, 3);
    assert.equal(report.catalogueCoverage, 0.3);
  });

  it("reports channel recall, exclusive contribution, overlap and quota diagnostics", () => {
    const report = evaluateCandidateRecall({
      schemaVersion: 1, benchmarkId: "channel-fixture-v1",
      catalogueSnapshotId: "catalogue-snapshot-test", catalogueItemCount: 4,
      judgements: [{
        queryId: "similar-title", relevantCanonicalIds: [a, b],
        retrieval: result("similar_to_title", [
          {
            canonicalId: a, retrievalOrder: 0, channelCount: 2,
            contributions: [
              { channel: "item-neighbour", evidenceRefs: [] },
              { channel: "lexical", evidenceRefs: [] },
            ],
            evidenceRefs: [],
          },
          candidate(b, "lexical"),
          candidate(c, "item-neighbour"),
        ], [
          { channel: "item-neighbour", returnedCount: 2, admittedCount: 2, quotaDroppedCount: 1, globalDroppedCount: 0, anchorExcludedCount: 0, sourceTruncated: false },
          { channel: "lexical", returnedCount: 1, admittedCount: 1, quotaDroppedCount: 0, globalDroppedCount: 0, anchorExcludedCount: 0, sourceTruncated: false },
        ]),
      }],
    });

    const item = report.byChannel.find((entry) => entry.channel === "item-neighbour")!;
    const lexical = report.byChannel.find((entry) => entry.channel === "lexical")!;
    assert.equal(item.retrievedRelevantCount, 1);
    assert.equal(item.exclusiveRelevantCount, 0);
    assert.equal(item.quotaDroppedCount, 1);
    assert.equal(lexical.retrievedRelevantCount, 2);
    assert.equal(lexical.exclusiveRelevantCount, 1);
    assert.equal(report.channelPairwiseJaccard.find((entry) =>
      entry.left === "item-neighbour" && entry.right === "lexical")?.jaccard, 1 / 3);
  });


  it("separates pre-quota, post-quota and post-global-cap relevance loss", () => {
    const retrieval = result("mood", [candidate(a, "lexical")], [
      { channel: "lexical", returnedCount: 2, admittedCount: 1, quotaDroppedCount: 1, globalDroppedCount: 0, anchorExcludedCount: 0, sourceTruncated: false },
      { channel: "item-neighbour", returnedCount: 2, admittedCount: 0, quotaDroppedCount: 0, globalDroppedCount: 2, anchorExcludedCount: 0, sourceTruncated: true },
    ], [
      { channel: "lexical", candidateIds: [a, b], postQuotaCandidateIds: [a], sourceTruncated: false },
      { channel: "item-neighbour", candidateIds: [b, c], postQuotaCandidateIds: [b, c], sourceTruncated: true },
    ]);
    const report = evaluateCandidateRecall({
      schemaVersion: 1, benchmarkId: "channel-stage-loss-v1",
      catalogueSnapshotId: "catalogue-snapshot-test", catalogueItemCount: 4,
      judgements: [{ queryId: "mood", relevantCanonicalIds: [a, b, c], retrieval }],
    });
    const lexical = report.byChannel.find(item => item.channel === "lexical")!;
    const neighbour = report.byChannel.find(item => item.channel === "item-neighbour")!;
    assert.equal(lexical.preQuotaRetrievedRelevantCount, 2);
    assert.equal(lexical.postQuotaRetrievedRelevantCount, 1);
    assert.equal(lexical.retrievedRelevantCount, 1);
    assert.equal(lexical.quotaDroppedRelevantCount, 1);
    assert.equal(lexical.globalCapDroppedRelevantCount, 0);
    assert.equal(neighbour.preQuotaRetrievedRelevantCount, 2);
    assert.equal(neighbour.postQuotaRetrievedRelevantCount, 2);
    assert.equal(neighbour.retrievedRelevantCount, 0);
    assert.equal(neighbour.globalCapDroppedRelevantCount, 2);
    assert.equal(neighbour.sourceTruncatedQueryCount, 1);
    assert.equal(lexical.exclusiveRelevantCount, 1);
    assert.equal(neighbour.exclusiveRelevantCount, 1);
    assert.equal(report.channelPairwiseJaccard.find(item =>
      item.left === "item-neighbour" && item.right === "lexical")?.jaccard, 1 / 3);
  });

  it("does not mistake the same ID in different queries for channel overlap", () => {
    const report = evaluateCandidateRecall({
      schemaVersion: 1, benchmarkId: "query-local-overlap-v1",
      catalogueSnapshotId: "catalogue-snapshot-test", catalogueItemCount: 4,
      judgements: [{
        queryId: "query-one", relevantCanonicalIds: [a],
        retrieval: result("mood", [candidate(a, "lexical")]),
      }, {
        queryId: "query-two", relevantCanonicalIds: [a],
        retrieval: result("similar_to_title", [candidate(a, "item-neighbour")]),
      }],
    });
    assert.equal(report.channelPairwiseJaccard.find((entry) =>
      entry.left === "item-neighbour" && entry.right === "lexical")?.jaccard, 0);
  });

  it("rejects ambiguous cutoff metrics because retrievalOrder is not a rank", () => {
    assert.throws(() => evaluateCandidateRecall({
      schemaVersion: 1, benchmarkId: "invalid-cutoff",
      catalogueSnapshotId: "snapshot", catalogueItemCount: 2, cutoffs: [5],
      judgements: [{
        queryId: "q", relevantCanonicalIds: [a],
        retrieval: result("mood", [candidate(a, "lexical")]),
      }],
    }), /not a rank/);
  });

  it("rejects duplicate query IDs, duplicate relevance labels and invalid catalogue sizes", () => {
    const base = {
      schemaVersion: 1 as const, benchmarkId: "invalid", catalogueSnapshotId: "snapshot",
      catalogueItemCount: 2,
      judgements: [{
        queryId: "q", relevantCanonicalIds: [a, a],
        retrieval: result("mood", []),
      }],
    };
    assert.throws(() => evaluateCandidateRecall(base), /Duplicate relevance label/);
    assert.throws(() => evaluateCandidateRecall({ ...base, catalogueItemCount: 0 }), /positive integer/);
  });
});
