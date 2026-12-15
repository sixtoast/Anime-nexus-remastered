import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import type { CompiledBenchmarkRelevance } from "../lib/recommendation-benchmark-annotations.ts";
import {
  evaluateRecommendationRanking,
  type RecommendationRankingOutput,
} from "../lib/recommendation-ranking-evaluation.ts";

interface RecommendationRunFile {
  readonly schemaVersion: 1;
  readonly benchmarkId: string;
  readonly catalogueSnapshotId: string;
  readonly recommendations: readonly {
    readonly queryId: string;
    readonly recommendation: RecommendationRankingOutput;
  }[];
}

function argument(args: readonly string[], name: string, required = true): string | undefined {
  const index = args.indexOf(name);
  if (index < 0) {
    if (required) throw new TypeError(`Missing required argument ${name}`);
    return undefined;
  }
  const value = args[index + 1];
  if (!value || value.startsWith("--")) throw new TypeError(`Argument ${name} requires a value`);
  return value;
}

function assertWithin(root: string, candidate: string): void {
  const rel = relative(root, candidate);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
    throw new TypeError("Evaluation output must remain inside data/benchmarks/evaluation-results");
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const compiledPath = resolve(process.cwd(), argument(args, "--compiled-labels")!);
  const runsPath = resolve(process.cwd(), argument(args, "--recommendation-runs")!);
  const outputName = argument(args, "--output")!;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}\.json$/.test(outputName)) {
    throw new TypeError("--output must be a safe .json filename");
  }
  const cutoffArg = argument(args, "--cutoffs", false);
  const cutoffs = cutoffArg === undefined ? undefined : cutoffArg.split(",").map(value => Number(value));
  const [compiled, runs] = await Promise.all([
    readFile(compiledPath, "utf8").then(value => JSON.parse(value) as CompiledBenchmarkRelevance),
    readFile(runsPath, "utf8").then(value => JSON.parse(value) as RecommendationRunFile),
  ]);
  if (runs.schemaVersion !== 1 || runs.benchmarkId !== compiled.benchmarkId ||
      runs.catalogueSnapshotId !== compiled.catalogueSnapshotId) {
    throw new TypeError("Recommendation runs must match the compiled benchmark and frozen snapshot");
  }
  const report = evaluateRecommendationRanking({
    compiled,
    recommendations: runs.recommendations,
    cutoffs,
  });
  const outputRoot = resolve(process.cwd(), "data/benchmarks/evaluation-results");
  await mkdir(outputRoot, { recursive: true, mode: 0o700 });
  const outputPath = resolve(outputRoot, outputName);
  assertWithin(outputRoot, outputPath);
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
    mode: 0o600,
  });
  process.stdout.write(`Ranking evaluation written to ${relative(process.cwd(), outputPath)}\n`);
}

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
