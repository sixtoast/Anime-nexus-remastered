import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";

function media(id: number): AniListBenchmarkMedia {
  return { id, idMal: null, title: { userPreferred: `Recall CLI ${id}` }, format: "TV",
    status: "FINISHED", season: "AUTUMN", seasonYear: 2024, startDate: { year: 2024 },
    episodes: 12, duration: 24, genres: ["Fantasy"], averageScore: 80, popularity: 100,
    favourites: 10, isAdult: false, tags: [], relations: { edges: [] },
    siteUrl: `https://anilist.co/anime/${id}`, updatedAt: 1 };
}

describe("candidate recall evaluation CLI", () => {
  it("checks snapshot and task alignment before writing a recall report", async () => {
    const root = process.cwd();
    const runId = randomUUID().replaceAll("-", "").slice(0, 12);
    const benchmarkId = `recall-test-${runId}`;
    const queryId = `recall-query-${runId}`;
    const snapshotDirectory = join(root, "data/benchmarks/catalogue-snapshots", runId);
    const annotationsRoot = join(root, "data/benchmarks/annotations");
    const benchmarkDirectory = join(annotationsRoot, benchmarkId);
    const queryDirectory = join(benchmarkDirectory, queryId);
    const snapshotPath = join(snapshotDirectory, "snapshot.json");
    const labelsPath = join(benchmarkDirectory, "compiled-relevance.json");
    const retrievalPath = join(queryDirectory, "retrieval-runs.json");
    const outputPath = join(benchmarkDirectory, "candidate-recall-report.json");
    await mkdir(snapshotDirectory, { recursive: true });
    await mkdir(queryDirectory, { recursive: true });
    try {
      const snapshot = createAniListBenchmarkSnapshot({
        capturedAt: "2026-12-13T12:00:00.000Z", pagesPerSliceLimit: 1,
        slices: [{ id: "popular", sort: "POPULARITY_DESC", perPage: 50, pagesRequested: 1,
          pagesFetched: 1, hasNextPage: false, records: [media(9911), media(9912)] }],
      });
      const candidateId = snapshot.items[0].benchmarkEntityId;
      const compiled = {
        schemaVersion: 1, benchmarkId, catalogueSnapshotId: snapshot.snapshotId, compiledAt: "2026-12-13T13:00:00.000Z",
        queries: [{ queryId, task: "mood", relevantCanonicalIds: [candidateId], sliceLabels: ["mood"],
          reviewedCandidateCount: 1, unresolvedConstraintCount: 0, ineligibleCandidateCount: 0, nonRelevantCandidateCount: 0 }],
        totals: { pooledCandidateCount: 1, relevantCandidateCount: 1, unresolvedConstraintCount: 0, ineligibleCandidateCount: 0, nonRelevantCandidateCount: 0 },
      };
      const retrievalRuns = {
        schemaVersion: 1, benchmarkId, catalogueSnapshotId: snapshot.snapshotId,
        queries: [{ queryId, retrieval: {
          schemaVersion: 1,
          candidates: [{ canonicalId: candidateId, retrievalOrder: 0, contributions: [{ channel: "lexical", evidenceRefs: ["fixture:lexical"] }], channelCount: 1, evidenceRefs: ["fixture:lexical"] }],\n          channelCandidates: [{ channel: "lexical", candidateIds: [candidateId], postQuotaCandidateIds: [candidateId], sourceTruncated: false }],
          diagnostics: { task: "mood", requestedLimit: 10, maximumCandidates: 300, candidateCount: 1, uniqueCandidateCount: 1, duplicateChannelContributions: 0, globallyTruncated: false,
            channels: [{ channel: "lexical", returnedCount: 1, admittedCount: 1, quotaDroppedCount: 0, globalDroppedCount: 0, anchorExcludedCount: 0, sourceTruncated: false }] },
        } }],
      };
      await writeFile(snapshotPath, JSON.stringify(snapshot), "utf8");
      await writeFile(labelsPath, JSON.stringify(compiled), "utf8");
      await writeFile(retrievalPath, JSON.stringify(retrievalRuns), "utf8");
      const execution = spawnSync(process.execPath, [
        "--experimental-strip-types", "scripts/evaluate-candidate-recall.ts",
        "--snapshot", relative(root, snapshotPath),
        "--compiled-labels", relative(root, labelsPath),
        "--retrieval-runs", relative(root, retrievalPath),
      ], { cwd: root, encoding: "utf8" });
      assert.equal(execution.status, 0, execution.stderr || execution.stdout);
      const report = JSON.parse(await readFile(outputPath, "utf8"));
      assert.equal(report.overall.recall, 1);
      assert.equal(report.byTask.mood.recall, 1);
      assert.equal(report.byChannel.find((item: { channel: string }) => item.channel === "lexical").retrievedRelevantCount, 1);\n      assert.equal(report.byChannel.find((item: { channel: string }) => item.channel === "lexical").preQuotaRetrievedRelevantCount, 1);
    } finally {
      await rm(snapshotDirectory, { recursive: true, force: true });
      await rm(benchmarkDirectory, { recursive: true, force: true });
    }
  });
});
