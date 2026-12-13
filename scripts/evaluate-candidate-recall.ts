import { mkdir, readFile, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import type { CanonicalAnimeId } from "../lib/domain/anime-identity.ts";
import type { CandidateRetrievalResult, CandidateRetrievalChannel, CandidateRetrievalContribution } from "../lib/recommendation-retrieval.ts";
import type { CompiledBenchmarkRelevance } from "../lib/recommendation-benchmark-annotations.ts";
import { evaluateCandidateRecall, type CandidateRecallJudgement } from "../lib/candidate-recall-evaluation.ts";
import { validateAniListBenchmarkSnapshot, type AniListBenchmarkSnapshot } from "../lib/anilist-benchmark-snapshot.ts";

const CHANNELS = new Set<CandidateRetrievalChannel>([
  "preference-profile", "explicit-feature-target", "item-neighbour", "lexical", "relationship-graph",
]);
function requiredArgument(args: readonly string[], name: string): string {
  const index = args.indexOf(name);
  if (index < 0 || !args[index + 1]) throw new TypeError(`Missing required argument ${name}`);
  return args[index + 1];
}
function isWithin(root: string, candidate: string): boolean {
  const path = relative(root, candidate);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !path.startsWith(sep);
}
function validateRetrievalResult(
  value: CandidateRetrievalResult,
  queryId: string,
  expectedTask: string,
  catalogueIds: ReadonlySet<string>,
): void {
  if (value.schemaVersion !== 1 || !Array.isArray(value.candidates) || !value.diagnostics ||
      value.diagnostics.task !== expectedTask || !Array.isArray(value.diagnostics.channels)) {
    throw new TypeError(`Retrieval result for ${queryId} has an invalid schema or task`);
  }
  if (value.diagnostics.candidateCount !== value.candidates.length ||
      value.diagnostics.uniqueCandidateCount !== value.candidates.length) {
    throw new TypeError(`Retrieval candidate counts do not match the candidate list for ${queryId}`);
  }
  const candidateIds = new Set<string>();
  const orders = new Set<number>();
  const finalByChannel = new Map<CandidateRetrievalChannel, Set<string>>();
  for (const candidate of value.candidates) {
    if (!catalogueIds.has(candidate.canonicalId)) throw new TypeError(`Retrieved ID is outside the frozen catalogue for ${queryId}`);
    if (candidateIds.has(candidate.canonicalId)) throw new TypeError(`Duplicate retrieved candidate for ${queryId}`);
    candidateIds.add(candidate.canonicalId);
    if (!Number.isSafeInteger(candidate.retrievalOrder) || candidate.retrievalOrder < 0 || orders.has(candidate.retrievalOrder)) {
      throw new TypeError(`Invalid retrieval admission order for ${queryId}`);
    }
    orders.add(candidate.retrievalOrder);
    const contributionChannels = candidate.contributions.map((item: CandidateRetrievalContribution) => item.channel);
    if (!contributionChannels.length || contributionChannels.some((channel: CandidateRetrievalChannel) => !CHANNELS.has(channel)) ||
        new Set(contributionChannels).size !== contributionChannels.length ||
        candidate.channelCount !== contributionChannels.length) {
      throw new TypeError(`Invalid channel contributions for candidate in ${queryId}`);
    }
    for (const channel of contributionChannels) {
      const ids = finalByChannel.get(channel) ?? new Set<string>();
      ids.add(candidate.canonicalId);
      finalByChannel.set(channel, ids);
    }
  }
  if (orders.size && Math.max(...orders) !== orders.size - 1) {
    throw new TypeError(`Retrieval admission order must be contiguous for ${queryId}`);
  }

  const diagnosticByChannel = new Map<CandidateRetrievalChannel, CandidateRetrievalResult["diagnostics"]["channels"][number]>();
  for (const diagnostic of value.diagnostics.channels) {
    if (!CHANNELS.has(diagnostic.channel) || diagnosticByChannel.has(diagnostic.channel)) {
      throw new TypeError(`Invalid or duplicate channel diagnostics for ${queryId}`);
    }
    diagnosticByChannel.set(diagnostic.channel, diagnostic);
    for (const count of [diagnostic.returnedCount, diagnostic.admittedCount, diagnostic.quotaDroppedCount,
      diagnostic.globalDroppedCount, diagnostic.anchorExcludedCount]) {
      if (!Number.isSafeInteger(count) || count < 0) throw new TypeError(`Invalid channel diagnostic count for ${queryId}`);
    }
    if (typeof diagnostic.sourceTruncated !== "boolean") throw new TypeError(`Invalid bounded-scan diagnostic for ${queryId}`);
    if (diagnostic.admittedCount !== (finalByChannel.get(diagnostic.channel)?.size ?? 0)) {
      throw new TypeError(`Admitted channel count does not match final candidates for ${queryId}`);
    }
  }

  if (value.channelCandidates !== undefined) {
    if (!Array.isArray(value.channelCandidates)) throw new TypeError(`Channel candidate sidecar is invalid for ${queryId}`);
    const sidecarByChannel = new Map<CandidateRetrievalChannel, {
      readonly preQuota: Set<string>;
      readonly postQuota: Set<string>;
      readonly sourceTruncated: boolean;
    }>();
    for (const channelSet of value.channelCandidates) {
      if (!CHANNELS.has(channelSet.channel) || sidecarByChannel.has(channelSet.channel)) {
        throw new TypeError(`Invalid or duplicate channel candidate sidecar for ${queryId}`);
      }
      if (typeof channelSet.sourceTruncated !== "boolean" ||
          new Set(channelSet.candidateIds).size !== channelSet.candidateIds.length ||
          new Set(channelSet.postQuotaCandidateIds).size !== channelSet.postQuotaCandidateIds.length) {
        throw new TypeError(`Invalid channel candidate sets for ${queryId}`);
      }
      const preQuota = new Set<string>(channelSet.candidateIds);
      const postQuota = new Set<string>(channelSet.postQuotaCandidateIds);
      if ([...preQuota, ...postQuota].some(id => !catalogueIds.has(id)) ||
          [...postQuota].some(id => !preQuota.has(id))) {
        throw new TypeError(`Channel candidate stages must be snapshot-bound and nested for ${queryId}`);
      }
      const diagnostic = diagnosticByChannel.get(channelSet.channel);
      if (!diagnostic || diagnostic.returnedCount !== preQuota.size ||
          diagnostic.quotaDroppedCount !== Math.max(0, preQuota.size - postQuota.size) ||
          diagnostic.sourceTruncated !== channelSet.sourceTruncated) {
        throw new TypeError(`Channel sidecar does not match diagnostics for ${queryId}`);
      }
      const finalIds = finalByChannel.get(channelSet.channel) ?? new Set<string>();
      if ([...finalIds].some(id => !postQuota.has(id))) {
        throw new TypeError(`Final channel admissions must be in the post-quota set for ${queryId}`);
      }
      const droppedByGlobalCap = [...postQuota].filter(id => !candidateIds.has(id)).length;
      if (diagnostic.globalDroppedCount !== droppedByGlobalCap) {
        throw new TypeError(`Global-cap drops do not match channel sidecar for ${queryId}`);
      }
      sidecarByChannel.set(channelSet.channel, { preQuota, postQuota, sourceTruncated: channelSet.sourceTruncated });
    }
    for (const channel of finalByChannel.keys()) {
      if (!sidecarByChannel.has(channel)) throw new TypeError(`Final channel contribution is missing its sidecar for ${queryId}`);
    }
    if (sidecarByChannel.size !== diagnosticByChannel.size) {
      throw new TypeError(`Channel sidecar and diagnostics must cover the same channels for ${queryId}`);
    }
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const projectRoot = resolve(process.cwd());
  const snapshotRoot = resolve(projectRoot, "data/benchmarks/catalogue-snapshots");
  const annotationsRoot = resolve(projectRoot, "data/benchmarks/annotations");
  const snapshotPath = resolve(projectRoot, requiredArgument(args, "--snapshot"));
  const labelsPath = resolve(projectRoot, requiredArgument(args, "--compiled-labels"));
  const retrievalPath = resolve(projectRoot, requiredArgument(args, "--retrieval-runs"));
  if (!isWithin(snapshotRoot, snapshotPath)) throw new TypeError("Snapshot must be inside data/benchmarks/catalogue-snapshots");
  for (const path of [labelsPath, retrievalPath]) {
    if (!isWithin(annotationsRoot, path) || path.split(sep).includes("private")) {
      throw new TypeError("Compiled labels and retrieval runs must be inside the local annotation directory, not private sidecars");
    }
  }

  const snapshot = JSON.parse(await readFile(snapshotPath, "utf8")) as AniListBenchmarkSnapshot;
  const labels = JSON.parse(await readFile(labelsPath, "utf8")) as CompiledBenchmarkRelevance;
  const retrievalRuns = JSON.parse(await readFile(retrievalPath, "utf8")) as {
    readonly schemaVersion: 1;
    readonly benchmarkId: string;
    readonly catalogueSnapshotId: string;
    readonly queries: readonly { readonly queryId: string; readonly retrieval: CandidateRetrievalResult }[];
  };
  validateAniListBenchmarkSnapshot(snapshot);
  if (labels.schemaVersion !== 1 || retrievalRuns.schemaVersion !== 1 ||
      labels.benchmarkId !== retrievalRuns.benchmarkId ||
      labels.catalogueSnapshotId !== snapshot.snapshotId ||
      retrievalRuns.catalogueSnapshotId !== snapshot.snapshotId) {
    throw new TypeError("Snapshot, compiled labels and retrieval runs must belong to the same benchmark");
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(labels.benchmarkId)) {
    throw new TypeError("Benchmark ID must be a safe 1-64 character identifier");
  }
  const catalogueIds = new Set(snapshot.items.map(item => item.benchmarkEntityId));
  const retrievalByQuery = new Map<string, CandidateRetrievalResult>();
  for (const item of retrievalRuns.queries) {
    if (!item.queryId || retrievalByQuery.has(item.queryId)) throw new TypeError("Retrieval query IDs must be non-empty and unique");
    retrievalByQuery.set(item.queryId, item.retrieval);
  }
  if (retrievalByQuery.size !== labels.queries.length) throw new TypeError("Every compiled query must have exactly one retrieval result");
  const judgements: CandidateRecallJudgement[] = labels.queries.map(query => {
    const retrieval = retrievalByQuery.get(query.queryId);
    if (!retrieval) throw new TypeError(`Missing retrieval result for query ${query.queryId}`);
    if (query.relevantCanonicalIds.some(id => !catalogueIds.has(id))) {
      throw new TypeError(`Compiled relevance label is outside the frozen catalogue for ${query.queryId}`);
    }
    validateRetrievalResult(retrieval, query.queryId, query.task, catalogueIds);
    return {
      queryId: query.queryId,
      relevantCanonicalIds: query.relevantCanonicalIds,
      sliceLabels: query.sliceLabels,
      retrieval,
    };
  });
  const report = evaluateCandidateRecall({
    schemaVersion: 1,
    benchmarkId: labels.benchmarkId,
    catalogueSnapshotId: snapshot.snapshotId,
    catalogueItemCount: snapshot.items.length,
    judgements,
  });
  const outputDirectory = resolve(annotationsRoot, labels.benchmarkId);
  await mkdir(outputDirectory, { recursive: true, mode: 0o700 });
  const outputPath = resolve(outputDirectory, "candidate-recall-report.json");
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}
`, {
    encoding: "utf8", flag: "wx", mode: 0o600,
  });
  console.log(`Candidate recall report: ${outputPath}`);
  console.log(`Queries: ${report.evaluatedQueryCount}; relevant labels: ${report.overall.relevantCount}; retrieved relevant: ${report.overall.retrievedRelevantCount}; recall: ${report.overall.recall}`);
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
