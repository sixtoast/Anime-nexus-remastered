import { mkdir, readFile, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import type { RecommendationLedgerExport } from "../lib/recommendation-feedback-service.ts";
import { validateRecommendationLedgerExport } from "../lib/recommendation-feedback-service.ts";
import { buildRecommendationOutcomeAttribution } from "../lib/recommendation-outcome-attribution.ts";
import { evaluateRecommendationOutcomes } from "../lib/recommendation-outcome-evaluation.ts";

function required(args: readonly string[], name: string): string {
  const index = args.indexOf(name);
  if (index < 0 || !args[index + 1] || args[index + 1].startsWith("--")) {
    throw new TypeError(`Missing required argument ${name}`);
  }
  return args[index + 1];
}

function optionalInteger(args: readonly string[], name: string): number | undefined {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  const raw = args[index + 1];
  if (!raw || raw.startsWith("--") || !/^[1-9][0-9]*$/.test(raw)) {
    throw new TypeError(`${name} must be a positive integer`);
  }
  return Number(raw);
}

function within(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !rel.startsWith(sep);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const root = resolve(process.cwd());
  const privateRoot = resolve(root, "data/recommendation-outcomes");
  const inputPath = resolve(root, required(args, "--input"));
  const outputPath = resolve(privateRoot, "outcome-report.json");
  if (!within(privateRoot, inputPath)) {
    throw new TypeError("Outcome export must be inside ignored data/recommendation-outcomes/");
  }
  const minimumExposureCount = optionalInteger(args, "--minimum-exposures");
  const raw = JSON.parse(await readFile(inputPath, "utf8")) as RecommendationLedgerExport;
  const exported = validateRecommendationLedgerExport(raw);
  const attribution = buildRecommendationOutcomeAttribution(exported.ledger);
  const report = evaluateRecommendationOutcomes({ attribution, minimumExposureCount });

  await mkdir(privateRoot, { recursive: true, mode: 0o700 });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
    mode: 0o600,
  });
  console.log(`Outcome report: ${relative(root, outputPath)}`);
  console.log(`Readiness: ${report.readiness}; exposures: ${report.exposureCount}; interactions: ${report.interactionCount}`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
