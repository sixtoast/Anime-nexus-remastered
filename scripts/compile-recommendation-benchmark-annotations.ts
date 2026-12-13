import { mkdir, readFile, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import type { RecommendationBenchmarkAnnotationSet } from "../lib/recommendation-benchmark-annotations.ts";
import { compileRecommendationBenchmarkRelevance } from "../lib/recommendation-benchmark-annotations.ts";
import { validateAniListBenchmarkSnapshot, type AniListBenchmarkSnapshot } from "../lib/anilist-benchmark-snapshot.ts";

function requiredArgument(args: readonly string[], name: string): string {
  const index = args.indexOf(name);
  if (index < 0 || !args[index + 1]) throw new TypeError(`Missing required argument ${name}`);
  return args[index + 1];
}
function isWithin(root: string, candidate: string): boolean {
  const path = relative(root, candidate);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !path.startsWith(sep);
}
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const projectRoot = resolve(process.cwd());
  const snapshotRoot = resolve(projectRoot, "data/benchmarks/catalogue-snapshots");
  const annotationsRoot = resolve(projectRoot, "data/benchmarks/annotations");
  const snapshotPath = resolve(projectRoot, requiredArgument(args, "--snapshot"));
  const annotationsPath = resolve(projectRoot, requiredArgument(args, "--annotations"));
  const compiledAt = requiredArgument(args, "--compiled-at");

  if (!isWithin(snapshotRoot, snapshotPath)) {
    throw new TypeError("Snapshot input must be inside data/benchmarks/catalogue-snapshots");
  }
  if (!isWithin(annotationsRoot, annotationsPath) || annotationsPath.split(sep).includes("private") ||
      annotationsPath.endsWith("provenance-sidecar.json")) {
    throw new TypeError("Annotation input must be a reviewer annotation file, not a private provenance sidecar");
  }

  const snapshot = JSON.parse(await readFile(snapshotPath, "utf8")) as AniListBenchmarkSnapshot;
  const annotations = JSON.parse(await readFile(annotationsPath, "utf8")) as RecommendationBenchmarkAnnotationSet;
  validateAniListBenchmarkSnapshot(snapshot);
  const compiled = compileRecommendationBenchmarkRelevance({ annotations, snapshot, compiledAt });
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(compiled.benchmarkId)) {
    throw new TypeError("Benchmark ID must be a safe 1-64 character identifier");
  }

  const outputDirectory = resolve(annotationsRoot, compiled.benchmarkId);
  await mkdir(outputDirectory, { recursive: true, mode: 0o700 });
  const outputPath = resolve(outputDirectory, "compiled-relevance.json");
  await writeFile(outputPath, `${JSON.stringify(compiled, null, 2)}\n`, {
    encoding: "utf8", flag: "wx", mode: 0o600,
  });
  console.log(`Compiled relevance labels: ${outputPath}`);
  console.log(`Queries: ${compiled.queries.length}; pooled candidates: ${compiled.totals.pooledCandidateCount}; relevant: ${compiled.totals.relevantCandidateCount}`);
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
