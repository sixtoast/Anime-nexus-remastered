import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { CanonicalAnimeId } from "../lib/domain/anime-identity.ts";
import type { BenchmarkPoolingSource, RecommendationBenchmarkQuery } from "../lib/recommendation-benchmark-annotations.ts";
import { validateAniListBenchmarkSnapshot, type AniListBenchmarkSnapshot } from "../lib/anilist-benchmark-snapshot.ts";
import { createRecommendationBenchmarkReviewPacket } from "../lib/recommendation-benchmark-packet.ts";

interface PreparePoolInput {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly createdAt: string;
  readonly catalogueSnapshotPath: string;
  readonly query: RecommendationBenchmarkQuery;
  readonly candidatesBySource: Partial<Record<BenchmarkPoolingSource, readonly CanonicalAnimeId[]>>;
  readonly randomControlCount: number;
  readonly randomSeed: string;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(`${field} must be a non-empty string`);
  return value;
}
function readInput(value: unknown): PreparePoolInput {
  if (!isRecord(value) || value.schemaVersion !== 1) throw new TypeError("Pool input must use schemaVersion 1");
  if (!isRecord(value.query)) throw new TypeError("Pool input requires one query object");
  if (!isRecord(value.candidatesBySource)) throw new TypeError("Pool input requires candidatesBySource");
  if (!Number.isSafeInteger(value.randomControlCount) || (value.randomControlCount as number) < 0) {
    throw new RangeError("randomControlCount must be a non-negative safe integer");
  }
  return {
    schemaVersion: 1,
    benchmarkId: requiredString(value.benchmarkId, "benchmarkId"),
    createdAt: requiredString(value.createdAt, "createdAt"),
    catalogueSnapshotPath: requiredString(value.catalogueSnapshotPath, "catalogueSnapshotPath"),
    query: value.query as unknown as RecommendationBenchmarkQuery,
    candidatesBySource: value.candidatesBySource as Partial<Record<BenchmarkPoolingSource, readonly CanonicalAnimeId[]>>,
    randomControlCount: value.randomControlCount as number,
    randomSeed: requiredString(value.randomSeed, "randomSeed"),
  };
}
async function main(): Promise<void> {
  const inputIndex = process.argv.indexOf("--input");
  if (inputIndex < 0 || !process.argv[inputIndex + 1]) {
    throw new TypeError("Usage: npm run benchmark:pool:prepare -- --input <local-input.json>");
  }
  const projectRoot = resolve(process.cwd());
  const inputPath = resolve(process.cwd(), process.argv[inputIndex + 1]);
  const input = readInput(JSON.parse(await readFile(inputPath, "utf8")) as unknown);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(input.query.queryId)) {
    throw new TypeError("Query ID must be a safe 1-64 character path segment");
  }
  const snapshotRoot = resolve(projectRoot, "data/benchmarks/catalogue-snapshots");
  const snapshotPath = resolve(projectRoot, input.catalogueSnapshotPath);
  if (!snapshotPath.startsWith(`${snapshotRoot}${sep}`)) {
    throw new TypeError("Catalogue snapshot must be inside data/benchmarks/catalogue-snapshots");
  }
  const snapshot = JSON.parse(await readFile(snapshotPath, "utf8")) as AniListBenchmarkSnapshot;
  validateAniListBenchmarkSnapshot(snapshot);
  const result = createRecommendationBenchmarkReviewPacket({
    benchmarkId: input.benchmarkId, createdAt: input.createdAt, query: input.query, snapshot,
    candidatesBySource: input.candidatesBySource, randomControlCount: input.randomControlCount, randomSeed: input.randomSeed,
  });
  const outputRoot = resolve(projectRoot, "data/benchmarks/annotations", input.benchmarkId, input.query.queryId);
  const privateRoot = resolve(outputRoot, "private");
  await mkdir(resolve(projectRoot, "data/benchmarks/annotations", input.benchmarkId), { recursive: true });
  await mkdir(outputRoot, { mode: 0o700 });
  await mkdir(privateRoot, { mode: 0o700 });
  const reviewerPath = resolve(outputRoot, "reviewer-pool.json");
  const templatePath = resolve(outputRoot, "annotation-template.json");
  const sidecarPath = resolve(privateRoot, "provenance-sidecar.json");
  await Promise.all([
    writeFile(reviewerPath, `${JSON.stringify(result.reviewerPacket, null, 2)}\n`, { encoding: "utf8", flag: "wx", mode: 0o600 }),
    writeFile(templatePath, `${JSON.stringify(result.annotationTemplate, null, 2)}\n`, { encoding: "utf8", flag: "wx", mode: 0o600 }),
    writeFile(sidecarPath, `${JSON.stringify(result.privateSidecar, null, 2)}\n`, { encoding: "utf8", flag: "wx", mode: 0o600 }),
  ]);
  console.log(`Reviewer packet: ${reviewerPath}`);
  console.log(`Annotation template: ${templatePath}`);
  console.log(`Private provenance sidecar: ${sidecarPath}`);
  console.log(`Candidates pooled: ${result.reviewerPacket.candidates.length}`);
}
await main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
