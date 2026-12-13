import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";

function media(id: number): AniListBenchmarkMedia {
  return { id, idMal: null, title: { userPreferred: `CLI Test ${id}` }, format: "TV",
    status: "FINISHED", season: "SPRING", seasonYear: 2024, startDate: { year: 2024 },
    episodes: 12, duration: 24, genres: ["Fantasy"], averageScore: 80, popularity: 100,
    favourites: 10, isAdult: false, tags: [], relations: { edges: [] },
    siteUrl: `https://anilist.co/anime/${id}`, updatedAt: 1 };
}

describe("benchmark packet preparation CLI", () => {
  it("writes separate reviewer, annotation and private provenance files without network access", async () => {
    const root = process.cwd();
    const runId = randomUUID().replaceAll("-", "").slice(0, 12);
    const benchmarkId = `cli-test-${runId}`;
    const queryId = `cli-query-${runId}`;
    const snapshotDirectory = join(root, "data/benchmarks/catalogue-snapshots", `cli-test-${runId}`);
    const annotationsRoot = join(root, "data/benchmarks/annotations");
    const inputPath = join(annotationsRoot, `${benchmarkId}-input.json`);
    const outputDirectory = join(annotationsRoot, benchmarkId, queryId);
    await mkdir(snapshotDirectory, { recursive: true });
    await mkdir(annotationsRoot, { recursive: true });
    try {
      const snapshot = createAniListBenchmarkSnapshot({
        capturedAt: "2026-12-13T12:00:00.000Z", pagesPerSliceLimit: 1,
        slices: [{ id: "popular", sort: "POPULARITY_DESC", perPage: 50, pagesRequested: 1,
          pagesFetched: 1, hasNextPage: false, records: [media(901), media(902), media(903), media(904)] }],
      });
      const snapshotPath = join(snapshotDirectory, "snapshot.json");
      await writeFile(snapshotPath, JSON.stringify(snapshot), "utf8");
      const ids = snapshot.items.map(item => item.benchmarkEntityId);
      const input = {
        schemaVersion: 1,
        benchmarkId,
        createdAt: "2026-12-13T13:00:00.000Z",
        catalogueSnapshotPath: relative(root, snapshotPath),
        query: {
          queryId, task: "mood",
          intentText: "Find a funny fantasy anime with strong character chemistry.",
          asOfDate: snapshot.asOfDate, anchorEntityIds: [], sliceLabels: ["mood"],
        },
        candidatesBySource: { lexical: [ids[0], ids[1]], "baseline-popular": [ids[1]] },
        randomControlCount: 1,
        randomSeed: `seed-${runId}`,
      };
      await writeFile(inputPath, JSON.stringify(input), "utf8");
      const execution = spawnSync(process.execPath, [
        "--experimental-strip-types", "scripts/prepare-recommendation-benchmark-pool.ts", "--input", relative(root, inputPath),
      ], { cwd: root, encoding: "utf8" });
      assert.equal(execution.status, 0, execution.stderr || execution.stdout);
      const reviewer = JSON.parse(await readFile(join(outputDirectory, "reviewer-pool.json"), "utf8"));
      const template = JSON.parse(await readFile(join(outputDirectory, "annotation-template.json"), "utf8"));
      const sidecar = JSON.parse(await readFile(join(outputDirectory, "private/provenance-sidecar.json"), "utf8"));
      assert.equal(reviewer.blindReview, true);
      assert.equal(reviewer.candidates.length, 3);
      assert.equal(template.ratings.length, 0);
      assert.equal(sidecar.randomSeed, input.randomSeed);
      assert.ok(sidecar.provenance.some((entry: { sources: string[] }) => entry.sources.includes("lexical") && entry.sources.includes("baseline-popular")));
      assert.equal(Object.hasOwn(reviewer.candidates[0], "popularity"), false);
    } finally {
      await rm(snapshotDirectory, { recursive: true, force: true });
      await rm(inputPath, { force: true });
      await rm(outputDirectory, { recursive: true, force: true });
      await rm(join(annotationsRoot, benchmarkId), { recursive: true, force: true });
    }
  });
});
