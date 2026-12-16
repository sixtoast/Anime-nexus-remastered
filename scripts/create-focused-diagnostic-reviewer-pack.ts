import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { createFocusedDiagnosticReviewerPack } from "../lib/focused-diagnostic-reviewer-pack.ts";

function parseArguments(argv: readonly string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith("--")) throw new TypeError(`Unexpected argument: ${argument}`);
    const key = argument.slice(2);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new TypeError(`Missing value for --${key}`);
    values[key] = value;
    index += 1;
  }
  return values;
}

function resolveWithinRoot(value: string, rootPath: string): string {
  const root = resolve(process.cwd(), rootPath);
  const absolutePath = resolve(process.cwd(), value);
  const relativePath = relative(root, absolutePath);
  if (!relativePath || relativePath.startsWith("..") || isAbsolute(relativePath)) {
    throw new TypeError(`Path must be inside ${rootPath}: ${value}`);
  }
  return absolutePath;
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
}

async function main(): Promise<void> {
  const args = parseArguments(process.argv.slice(2));
  for (const required of ["diagnostic", "reviewer-pool", "output-dir"]) {
    if (!args[required]) throw new TypeError(`Missing required --${required}`);
  }

  const diagnosticPath = resolveWithinRoot(args.diagnostic, "data/benchmarks/diagnostic-results");
  const reviewerPoolPath = resolveWithinRoot(args["reviewer-pool"], "data/benchmarks/annotations");
  const outputDirectory = resolveWithinRoot(args["output-dir"], "data/benchmarks/annotations");

  const diagnosticReport = await readJson(diagnosticPath) as Parameters<typeof createFocusedDiagnosticReviewerPack>[0]["diagnosticReport"];
  const sourceReviewerPool = await readJson(reviewerPoolPath) as Parameters<typeof createFocusedDiagnosticReviewerPack>[0]["sourceReviewerPool"];
  const result = createFocusedDiagnosticReviewerPack({ diagnosticReport, sourceReviewerPool });

  await mkdir(outputDirectory, { recursive: true, mode: 0o700 });
  await writeJson(resolve(outputDirectory, "reviewer-pool.json"), result.reviewerPool);
  await writeJson(resolve(outputDirectory, "diagnostic-review-template.json"), result.reviewTemplate);

  process.stdout.write(`Created blinded diagnostic reviewer pack with ${result.reviewerPool.candidates.length} candidates for ${result.reviewerPool.query.queryId}.\n`);
}

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
