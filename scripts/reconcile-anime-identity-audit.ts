import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { reconcileAnimeIdentityAudit } from "../lib/anime-identity-audit-reconciliation.ts";
import { PostgresAnimeIdentityRepository } from "../lib/postgres-anime-identity-repository.ts";
import type { AnimeIdentityAudit } from "../lib/anime-identity-audit.ts";

function argument(name: string): string | null {
  const prefix = `--${name}=`;
  const value = process.argv.slice(2).find(item => item.startsWith(prefix));
  return value === undefined ? null : value.slice(prefix.length);
}

async function main(): Promise<void> {
  const inputArg = argument("input");
  if (!inputArg?.trim()) {
    throw new TypeError("Usage: npm run identity:audit:reconcile -- --input=data/identity-audits/<audit>.json [--output=<path>]");
  }
  if (!process.env.ANIME_NEXUS_DATABASE_URL) {
    throw new Error("ANIME_NEXUS_DATABASE_URL is required for read-only repository reconciliation");
  }

  const parsed: unknown = JSON.parse(await readFile(resolve(process.cwd(), inputArg), "utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new TypeError("Input file does not contain an identity audit object");
  }

  const audit = parsed as AnimeIdentityAudit;
  const repository = new PostgresAnimeIdentityRepository();
  try {
    const reconciliation = await reconcileAnimeIdentityAudit(audit, repository);
    const outputArg = argument("output");
    if (outputArg !== null && !outputArg.trim()) throw new TypeError("--output requires a path");
    const outputPath = resolve(
      process.cwd(),
      outputArg ?? `data/identity-audits/reconciliation-${audit.auditId}.json`,
    );
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(reconciliation, null, 2)}\n`, {
      encoding: "utf8",
      flag: "wx",
    });
    process.stdout.write([
      "Identity audit reconciliation completed (read-only).",
      `Audit: ${audit.auditId}`,
      `Repository revision: ${reconciliation.repositoryRevision}`,
      `Unassigned cross-provider candidates: ${reconciliation.summary.crossProviderUnassigned}`,
      `Attach to existing: ${reconciliation.summary.crossProviderAttachToExisting}`,
      `Already linked: ${reconciliation.summary.crossProviderAlreadyLinked}`,
      `Conflicts: ${reconciliation.summary.crossProviderConflicts}`,
      `Provider-only unassigned: ${reconciliation.summary.providerOnlyUnassigned}`,
      `Database writes: ${reconciliation.safety.databaseWrites}`,
      `Output: ${outputPath}`,
      "",
    ].join("\n"));
  } finally {
    await repository.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Identity audit reconciliation failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
