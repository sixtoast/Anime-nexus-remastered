import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";

function media(id: number): AniListBenchmarkMedia {
  return { id, idMal: null, title: { userPreferred: `Compiler test ${id}` }, format: "TV",
    status: "FINISHED", season: "SUMMER", seasonYear: 2024, startDate: { year: 2024 },
    episodes: 12, duration: 24, genres: ["Fantasy"], averageScore: 80, popularity: 100,
    favourites: 10, isAdult: false, tags: [], relations: { edges: [] },
    siteUrl: `https://anilist.co/anime/${id}`, updatedAt: 1 };
}

describe("benchmark annotation compilation CLI", () => {
  it("validates completed reviewer labels and writes compiled recall labels locally", async () => {
    const root = process.cwd();
    const runId = randomUUID().replaceAll("-", "").slice(0, 12);
    const benchmarkId = `compile-test-${runId}`;
    const queryId = `compile-query-${runId}`;
    const snapshotDirectory = join(root, "data/benchmarks/catalogue-snapshots", runId);
    const annotationsRoot = join(root, "data/benchmarks/annotations");
    const annotationDirectory = join(annotationsRoot, benchmarkId, queryId);
    const snapshotPath = join(snapshotDirectory, "snapshot.json");
    const annotationsPath = join(annotationDirectory, "completed-annotations.json");
    const outputPath = join(annotationsRoot, benchmarkId, "compiled-relevance.json");
    await mkdir(snapshotDirectory, { recursive: true });
    await mkdir(annotationDirectory, { recursive: true });
    try {
      const snapshot = createAniListBenchmarkSnapshot({
        capturedAt: "2026-12-13T12:00:00.000Z", pagesPerSliceLimit: 1,
        slices: [{ id: "popular", sort: "POPULARITY_DESC", perPage: 50, pagesRequested: 1,
          pagesFetched: 1, hasNextPage: false, records: [media(9901)] }],
      });
      const candidateId = snapshot.items[0].benchmarkEntityId;
      const annotations = {
        schemaVersion: 1,
        protocolVersion: "1.0.0",
        benchmarkId,
        catalogueSnapshotId: snapshot.snapshotId,
        createdAt: "2026-12-13T12:01:00.000Z",
        queries: [{
          queryId, task: "mood",
          intentText: "Find a funny fantasy anime with a warm and hopeful atmosphere.",
          asOfDate: snapshot.asOfDate, anchorEntityIds: [], sliceLabels: ["mood"],
        }],
        candidatePools: [{ queryId, candidateEntityIds: [candidateId], blindReview: true }],
        ratings: [
          { queryId, candidateEntityId: candidateId, reviewerId: "reviewer-a", score: 3, constraintFit: "pass", reasonCodes: ["tone-fit"], reviewedAt: "2026-12-13T12:10:00.000Z" },
          { queryId, candidateEntityId: candidateId, reviewerId: "reviewer-b", score: 3, constraintFit: "pass", reasonCodes: ["premise-fit"], reviewedAt: "2026-12-13T12:11:00.000Z" },
        ],
        adjudications: [],
      };
      await writeFile(snapshotPath, JSON.stringify(snapshot), "utf8");
      await writeFile(annotationsPath, JSON.stringify(annotations), "utf8");
      const execution = spawnSync(process.execPath, [
        "--experimental-strip-types", "scripts/compile-recommendation-benchmark-annotations.ts",
        "--snapshot", relative(root, snapshotPath),
        "--annotations", relative(root, annotationsPath),
        "--compiled-at", "2026-12-13T12:30:00.000Z",
      ], { cwd: root, encoding: "utf8" });
      assert.equal(execution.status, 0, execution.stderr || execution.stdout);
      const compiled = JSON.parse(await readFile(outputPath, "utf8"));
      assert.deepEqual(compiled.queries[0].relevantCanonicalIds, [candidateId]);
      assert.equal(compiled.totals.relevantCandidateCount, 1);
    } finally {
      await rm(snapshotDirectory, { recursive: true, force: true });
      await rm(join(annotationsRoot, benchmarkId), { recursive: true, force: true });
    }
  });
});
