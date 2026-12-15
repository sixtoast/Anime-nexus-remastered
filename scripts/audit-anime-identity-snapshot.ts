import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createAnimeIdentityAudit } from "../lib/anime-identity-audit.ts";
import type { AniListBenchmarkSnapshot } from "../lib/anilist-benchmark-snapshot.ts";

function argument(name: string): string | null {
  const prefix = `--${name}=`;
  const value = process.argv.slice(2).find(item => item.startsWith(prefix));
  return value === undefined ? null : value.slice(prefix.length);
}

async function main(): Promise<void> {
  const inputArg = argument("input");
  if (!inputArg?.trim()) {
    throw new TypeError("Usage: npm run identity:audit:dry-run -- --input=data/benchmarks/catalogue-snapshots/<snapshot>.json [--output=<path>]");
  }

  const inputPath = resolve(process.cwd(), inputArg);
  const raw = await readFile(inputPath, "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new TypeError("Input file does not contain an AniList benchmark snapshot object");
  }

  const audit = createAnimeIdentityAudit({
    snapshot: parsed as AniListBenchmarkSnapshot,
    generatedAt: new Date().toISOString(),
  });
  const outputArg = argument("output");
  if (outputArg !== null && !outputArg.trim()) {
    throw new TypeError("--output requires a path");
  }
  const outputPath = resolve(
    process.cwd(),
    outputArg ?? `data/identity-audits/${audit.auditId}.json`,
  );

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(audit, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });

  process.stdout.write([
    "AniList identity audit completed (dry-run only).",
    `Snapshot: ${audit.source.snapshotId}`,
    `Audit: ${audit.auditId}`,
    `Records: ${audit.summary.totalRecords}`,
    `Cross-provider candidates: ${audit.summary.crossProviderCandidates}`,
    `Provider-only records: ${audit.summary.providerOnlyRecords}`,
    `Conflicted records: ${audit.summary.conflictedRecords}`,
    `Duplicate MAL IDs: ${audit.summary.duplicateMalIds}`,
    `Invalid MAL IDs: ${audit.summary.invalidMalIds}`,
    `Database writes: ${audit.safety.databaseWrites}`,
    `Canonical IDs minted: ${audit.safety.canonicalIdsMinted}`,
    `Output: ${outputPath}`,
    "",
  ].join("\n"));
}

main().catch((error: unknown) => {
  process.stderr.write(`Identity dry-run audit failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
