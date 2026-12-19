import { mkdir, readFile, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { evaluateSynopsisFeatureAdjudication, type SynopsisFeaturePrivateKey, type SynopsisFeatureReviewerFile } from "../lib/synopsis-feature-adjudication.ts";

function argument(args: readonly string[], name: string): string {
  const index = args.indexOf(name);
  if (index < 0 || !args[index + 1] || args[index + 1].startsWith("--")) throw new TypeError(`Missing required argument ${name}`);
  return args[index + 1];
}
function within(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !rel.startsWith(sep);
}
async function json(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const root = resolve(process.cwd());
  const diagnosticRoot = resolve(root, "data/benchmarks/diagnostic-results");
  const annotationRoot = resolve(root, "data/benchmarks/annotations");
  const packetPath = resolve(root, argument(args, "--packet"));
  const keyPath = resolve(root, argument(args, "--private-key"));
  const reviewerOnePath = resolve(root, argument(args, "--reviewer-one"));
  const reviewerTwoPath = resolve(root, argument(args, "--reviewer-two"));
  if (!within(diagnosticRoot, packetPath) || !within(diagnosticRoot, keyPath) ||
      !within(annotationRoot, reviewerOnePath) || !within(annotationRoot, reviewerTwoPath) ||
      [reviewerOnePath, reviewerTwoPath].some(path => path.split(sep).includes("private"))) {
    throw new TypeError("Packet and private key must be under diagnostic-results; reviewer files must be under annotations and outside private sidecars");
  }
  const packet = await json(packetPath) as Parameters<typeof evaluateSynopsisFeatureAdjudication>[0]["packet"];
  const privateKey = await json(keyPath) as SynopsisFeaturePrivateKey;
  const reviewerOne = await json(reviewerOnePath) as SynopsisFeatureReviewerFile;
  const reviewerTwo = await json(reviewerTwoPath) as SynopsisFeatureReviewerFile;
  const report = evaluateSynopsisFeatureAdjudication({ packet, privateKey, reviewerOne, reviewerTwo });
  const outputDirectory = resolve(diagnosticRoot, packet.packetId);
  if (!within(diagnosticRoot, outputDirectory)) throw new TypeError("Packet ID resolves outside the diagnostic-results directory");
  await mkdir(outputDirectory, { recursive: true, mode: 0o700 });
  const outputPath = resolve(outputDirectory, "synopsis-feature-adjudication-report.json");
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, { encoding: "utf8", flag: "wx", mode: 0o600 });
  process.stdout.write(`Private synopsis feature adjudication report: ${relative(root, outputPath)}\n`);
  for (const [feature, result] of Object.entries(report.featureAgreement)) {
    const prominence = result.jointlyPresentProminence.exactAgreementRate;
    process.stdout.write(`${feature}: judgement agreement ${result.exactAgreementRate.toFixed(3)}; prominence agreement ${prominence === null ? "n/a" : prominence.toFixed(3)} (${result.jointlyPresentProminence.jointlyPresentCount} jointly-present cases); matched both-yes ${result.rulePositive.bothYesCount}/${result.rulePositive.matchedCaseCount}; control both-yes ${result.ruleNegative.bothYesCount}/${result.ruleNegative.controlCaseCount}\n`);
  }
}
main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
