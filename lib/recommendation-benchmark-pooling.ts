import { createHash } from "node:crypto";
import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type {
  BenchmarkPoolingSource,
  RecommendationBenchmarkCandidatePool,
  RecommendationBenchmarkPoolProvenance,
} from "./recommendation-benchmark-annotations.ts";

const SOURCE_ORDER: readonly BenchmarkPoolingSource[] = [
  "preference-profile", "explicit-feature-target", "item-neighbour", "lexical",
  "relationship-graph", "baseline-popular", "editorial-control", "catalogue-random",
];
const SOURCE_SET = new Set<string>(SOURCE_ORDER);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export interface BuildBlindBenchmarkPoolInput {
  readonly queryId: string;
  readonly catalogueEntityIds: readonly CanonicalAnimeId[];
  readonly candidatesBySource: Partial<Record<BenchmarkPoolingSource, readonly CanonicalAnimeId[]>>;
  readonly randomControlCount: number;
  readonly randomSeed: string;
}

export interface BlindBenchmarkPoolBuildResult {
  /** Safe to hand to reviewers: contains no source/rank/score metadata. */
  readonly pool: RecommendationBenchmarkCandidatePool;
  /** Keep this sidecar separate from the reviewer-facing pool file. */
  readonly provenance: readonly RecommendationBenchmarkPoolProvenance[];
  readonly diagnostics: {
    readonly randomSeed: string;\n    readonly catalogueSize: number;
    readonly uniquePooledCandidateCount: number;
    readonly randomControlCount: number;
    readonly sourceCandidateCounts: Readonly<Partial<Record<BenchmarkPoolingSource, number>>>;
  };
}

/**
 * Creates a deterministic union pool. It never silently truncates candidates:
 * an exhaustive judged pool is preferable to a source-biased cutoff.
 */
export function buildBlindRecommendationBenchmarkPool(
  input: BuildBlindBenchmarkPoolInput,
): BlindBenchmarkPoolBuildResult {
  if (!input.queryId.trim()) throw new TypeError("A non-empty benchmark query ID is required");
  if (!input.randomSeed.trim() || input.randomSeed.length > 128) {
    throw new TypeError("A random seed between 1 and 128 characters is required");
  }
  if (!Number.isSafeInteger(input.randomControlCount) || input.randomControlCount < 0) {
    throw new RangeError("randomControlCount must be a non-negative safe integer");
  }
  if (new Set(input.catalogueEntityIds).size !== input.catalogueEntityIds.length) {
    throw new TypeError("Catalogue entity IDs must be unique");
  }
  if (!input.catalogueEntityIds.length) throw new TypeError("A frozen catalogue cannot be empty");

  if (!input.candidatesBySource || typeof input.candidatesBySource !== "object") {
    throw new TypeError("Candidate sources must be supplied as an object");
  }
  for (const source of Object.keys(input.candidatesBySource)) {
    if (!SOURCE_SET.has(source)) throw new TypeError(`Unknown benchmark pooling source: ${source}`);
  }

  const catalogue = new Set(input.catalogueEntityIds);
  const sourceByCandidate = new Map<CanonicalAnimeId, Set<BenchmarkPoolingSource>>();
  const sourceCandidateCounts: Partial<Record<BenchmarkPoolingSource, number>> = {};

  for (const source of SOURCE_ORDER) {
    const candidates = input.candidatesBySource[source] ?? [];
    if (!Array.isArray(candidates)) throw new TypeError(`Candidate source ${source} must be an array`);
    if (new Set(candidates).size !== candidates.length) {
      throw new TypeError(`Candidate IDs for ${source} must be unique`);
    }
    if (candidates.some(id => !catalogue.has(id))) {
      throw new TypeError(`Candidate source ${source} contains an ID outside the frozen catalogue`);
    }
    if (candidates.length) sourceCandidateCounts[source] = candidates.length;
    for (const id of candidates) {
      const sources = sourceByCandidate.get(id) ?? new Set<BenchmarkPoolingSource>();
      sources.add(source);
      sourceByCandidate.set(id, sources);
    }
  }

  const availableControls = input.catalogueEntityIds.filter(id => !sourceByCandidate.has(id));
  if (input.randomControlCount > availableControls.length) {
    throw new RangeError("randomControlCount exceeds the unpooled catalogue candidates available");
  }
  const randomControls = [...availableControls]
    .sort((left, right) => digest(`${input.randomSeed}\u0000${left}`).localeCompare(digest(`${input.randomSeed}\u0000${right}`)))
    .slice(0, input.randomControlCount);

  for (const id of randomControls) {
    sourceByCandidate.set(id, new Set<BenchmarkPoolingSource>(["catalogue-random"]));
  }
  if (!sourceByCandidate.size) throw new TypeError("A benchmark candidate pool cannot be empty");
  if (randomControls.length) sourceCandidateCounts["catalogue-random"] = randomControls.length;

  const provenance: RecommendationBenchmarkPoolProvenance[] = [...sourceByCandidate.entries()]
    .map(([candidateEntityId, sources]) => ({
      queryId: input.queryId,
      candidateEntityId,
      sources: SOURCE_ORDER.filter(source => sources.has(source)),
    }))
    .sort((left, right) => left.candidateEntityId.localeCompare(right.candidateEntityId));

  // Seeded opaque ordering prevents channel grouping and original rank leaking to reviewers.
  const candidateEntityIds = provenance
    .map(item => item.candidateEntityId)
    .sort((left, right) => digest(`blind-order\u0000${input.randomSeed}\u0000${left}`)
      .localeCompare(digest(`blind-order\u0000${input.randomSeed}\u0000${right}`)));

  return {
    pool: { queryId: input.queryId, candidateEntityIds, blindReview: true },
    provenance,
    diagnostics: {
      randomSeed: input.randomSeed,\n      catalogueSize: input.catalogueEntityIds.length,
      uniquePooledCandidateCount: candidateEntityIds.length,
      randomControlCount: randomControls.length,
      sourceCandidateCounts,
    },
  };
}
