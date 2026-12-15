import type {
  RecommendationAttributedExposure,
  RecommendationOutcomeAttribution,
} from "./recommendation-outcome-attribution.ts";

export type RecommendationOutcomeEvaluationDimension =
  | "task"
  | "engine-version"
  | "position"
  | "retrieval-source";

export interface RecommendationOutcomeMetrics {
  readonly exposureCount: number;
  readonly interactionExposureCount: number;
  readonly noInteractionExposureCount: number;
  readonly openedExposureCount: number;
  readonly savedExposureCount: number;
  readonly startedExposureCount: number;
  readonly completedExposureCount: number;
  readonly completedAfterStartCount: number;
  readonly droppedExposureCount: number;
  readonly explicitPreferenceCount: number;
  readonly explicitLikeCount: number;
  readonly explicitDislikeCount: number;
  readonly mixedPreferenceCount: number;
  readonly explicitRatingCount: number;
  readonly interactionExposureRate: number | null;
  readonly openRate: number | null;
  readonly saveRate: number | null;
  readonly startRate: number | null;
  readonly completionRate: number | null;
  readonly completionAfterStartRate: number | null;
  readonly dropRate: number | null;
  readonly explicitPreferenceCoverage: number | null;
  readonly explicitLikeRate: number | null;
  readonly explicitDislikeRate: number | null;
  readonly mixedPreferenceRate: number | null;
  readonly medianTimeToFirstInteractionMs: number | null;
  readonly reasonCounts: Readonly<Record<string, number>>;
}

export interface RecommendationOutcomeEvaluationGroup {
  readonly dimension: RecommendationOutcomeEvaluationDimension;
  readonly key: string;
  readonly metrics: RecommendationOutcomeMetrics;
}

export interface RecommendationOutcomeEvaluationReport {
  readonly schemaVersion: 1;
  readonly evaluationType: "descriptive-observational-outcomes";
  readonly consent: "active" | "inactive";
  readonly readiness: "no-consent" | "no-exposures" | "below-minimum" | "descriptive-ready";
  readonly minimumExposureCount: number;
  readonly exposureCount: number;
  readonly interactionCount: number;
  readonly overall: RecommendationOutcomeMetrics | null;
  readonly byTask: readonly RecommendationOutcomeEvaluationGroup[];
  readonly byEngineVersion: readonly RecommendationOutcomeEvaluationGroup[];
  readonly byPosition: readonly RecommendationOutcomeEvaluationGroup[];
  readonly byRetrievalSource: readonly RecommendationOutcomeEvaluationGroup[];
  readonly limitations: readonly string[];
}

const DEFAULT_MINIMUM_EXPOSURES = 20;
const MAXIMUM_MINIMUM_EXPOSURES = 100_000;

function ratio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function positionBucket(position: number): string {
  if (position === 0) return "1";
  if (position <= 2) return "2-3";
  if (position <= 5) return "4-6";
  return "7+";
}

function validateAttribution(attribution: RecommendationOutcomeAttribution): void {
  if (attribution.schemaVersion !== 1) throw new TypeError("Unsupported outcome-attribution schema");
  if (attribution.consent !== "active" && attribution.consent !== "inactive") {
    throw new TypeError("Outcome attribution has an unsupported consent state");
  }
  if (!Number.isSafeInteger(attribution.exposureCount) || attribution.exposureCount < 0 ||
      !Number.isSafeInteger(attribution.interactionCount) || attribution.interactionCount < 0) {
    throw new RangeError("Outcome attribution counts must be non-negative safe integers");
  }
  if (attribution.exposureCount !== attribution.exposures.length) {
    throw new TypeError("Outcome attribution exposure count does not match its exposure list");
  }
  const interactionCount = attribution.exposures.reduce(
    (count, exposure) => count + exposure.interactions.length,
    0,
  );
  if (attribution.interactionCount !== interactionCount) {
    throw new TypeError("Outcome attribution interaction count does not match its linked events");
  }
  const impressionIds = new Set<string>();
  for (const exposure of attribution.exposures) {
    if (impressionIds.has(exposure.impressionId)) throw new TypeError("Outcome attribution contains duplicate impression IDs");
    impressionIds.add(exposure.impressionId);
    if (!Number.isInteger(exposure.position) || exposure.position < 0) {
      throw new RangeError("Outcome exposure position must be a non-negative integer");
    }
    if (exposure.rank !== null && (!Number.isInteger(exposure.rank) || exposure.rank < 1)) {
      throw new RangeError("Outcome relevance rank must be null or a positive integer");
    }
    if (!exposure.engineVersion.trim()) throw new TypeError("Outcome exposure engineVersion must be non-empty");
    for (const interaction of exposure.interactions) {
      if (interaction.event.impressionId !== exposure.impressionId) {
        throw new TypeError("Outcome interaction is linked to a different impression");
      }
      if (!Number.isFinite(interaction.elapsedMs) || interaction.elapsedMs < 0) {
        throw new RangeError("Outcome interaction elapsed time must be finite and non-negative");
      }
    }
    const expectedFirstInteraction = exposure.interactions.length
      ? Math.min(...exposure.interactions.map(item => item.elapsedMs))
      : null;
    if (exposure.timeToFirstInteractionMs !== expectedFirstInteraction) {
      throw new TypeError("Outcome time-to-first-interaction does not match linked events");
    }
  }
  if (attribution.consent === "inactive" && attribution.exposures.length) {
    throw new TypeError("Inactive-consent attribution must not contain exposures");
  }
}

function buildMetrics(
  exposures: readonly RecommendationAttributedExposure[],
  minimumExposureCount: number,
): RecommendationOutcomeMetrics {
  const exposureCount = exposures.length;
  const interactionExposureCount = exposures.filter(item => item.interactions.length > 0).length;
  const openedExposureCount = exposures.filter(item => item.signals.opened).length;
  const savedExposureCount = exposures.filter(item => item.signals.saved).length;
  const startedExposureCount = exposures.filter(item => item.signals.started).length;
  const completedExposureCount = exposures.filter(item => item.signals.completed).length;
  const completedAfterStartCount = exposures.filter(item =>
    item.signals.started && item.signals.completed,
  ).length;
  const droppedExposureCount = exposures.filter(item => item.signals.dropped).length;
  const explicit = exposures.filter(item => item.signals.explicitPreference !== null);
  const explicitLikeCount = explicit.filter(item => item.signals.explicitPreference === "like").length;
  const explicitDislikeCount = explicit.filter(item => item.signals.explicitPreference === "dislike").length;
  const mixedPreferenceCount = explicit.filter(item => item.signals.explicitPreference === "mixed").length;
  const explicitRatingCount = exposures.reduce(
    (count, item) => count + item.signals.explicitRatings.length,
    0,
  );
  const enough = exposureCount >= minimumExposureCount;
  const firstInteractionTimes = exposures
    .map(item => item.timeToFirstInteractionMs)
    .filter((value): value is number => value !== null);
  const reasonCounts: Record<string, number> = {};
  if (enough) {
    for (const exposure of exposures) for (const reason of exposure.signals.reasons) {
      reasonCounts[reason.reason] = (reasonCounts[reason.reason] ?? 0) + 1;
    }
  }

  return {
    exposureCount,
    interactionExposureCount,
    noInteractionExposureCount: exposureCount - interactionExposureCount,
    openedExposureCount,
    savedExposureCount,
    startedExposureCount,
    completedExposureCount,
    completedAfterStartCount,
    droppedExposureCount,
    explicitPreferenceCount: explicit.length,
    explicitLikeCount,
    explicitDislikeCount,
    mixedPreferenceCount,
    explicitRatingCount,
    interactionExposureRate: enough ? ratio(interactionExposureCount, exposureCount) : null,
    openRate: enough ? ratio(openedExposureCount, exposureCount) : null,
    saveRate: enough ? ratio(savedExposureCount, exposureCount) : null,
    startRate: enough ? ratio(startedExposureCount, exposureCount) : null,
    completionRate: enough ? ratio(completedExposureCount, exposureCount) : null,
    completionAfterStartRate: enough ? ratio(completedAfterStartCount, startedExposureCount) : null,
    dropRate: enough ? ratio(droppedExposureCount, exposureCount) : null,
    explicitPreferenceCoverage: enough ? ratio(explicit.length, exposureCount) : null,
    explicitLikeRate: enough ? ratio(explicitLikeCount, explicit.length) : null,
    explicitDislikeRate: enough ? ratio(explicitDislikeCount, explicit.length) : null,
    mixedPreferenceRate: enough ? ratio(mixedPreferenceCount, explicit.length) : null,
    medianTimeToFirstInteractionMs: enough ? median(firstInteractionTimes) : null,
    reasonCounts,
  };
}

function groupBy(
  exposures: readonly RecommendationAttributedExposure[],
  dimension: RecommendationOutcomeEvaluationDimension,
  keyFor: (exposure: RecommendationAttributedExposure) => string | readonly string[],
  minimumExposureCount: number,
): RecommendationOutcomeEvaluationGroup[] {
  const groups = new Map<string, RecommendationAttributedExposure[]>();
  for (const exposure of exposures) {
    const keys = keyFor(exposure);
    for (const key of typeof keys === "string" ? [keys] : keys) {
      const values = groups.get(key) ?? [];
      values.push(exposure);
      groups.set(key, values);
    }
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, values]) => ({
      dimension,
      key,
      metrics: buildMetrics(values, minimumExposureCount),
    }));
}

export interface RecommendationOutcomeAttributionReader {
  outcomeAttribution(): Promise<{
    readonly snapshotRevision: number;
    /** Null means the service could not verify a stable ledger revision. */
    readonly attribution: RecommendationOutcomeAttribution | null;
  }>;
}

export interface RecommendationOutcomeServiceEvaluation {
  readonly snapshotRevision: number;
  readonly status: "evaluated" | "revision-unverified";
  readonly report: RecommendationOutcomeEvaluationReport | null;
}

/**
 * Evaluate only the revision-verified attribution read model exposed by the
 * feedback service. Sustained concurrent writes return no report, never stale
 * or partially verified outcome metrics.
 */
export async function evaluateRecommendationOutcomesFromService(input: {
  readonly reader: RecommendationOutcomeAttributionReader;
  readonly minimumExposureCount?: number;
}): Promise<RecommendationOutcomeServiceEvaluation> {
  const snapshot = await input.reader.outcomeAttribution();
  if (!Number.isSafeInteger(snapshot.snapshotRevision) || snapshot.snapshotRevision < 0) {
    throw new RangeError("Outcome attribution snapshot revision must be a non-negative safe integer");
  }
  if (snapshot.attribution === null) {
    return {
      snapshotRevision: snapshot.snapshotRevision,
      status: "revision-unverified",
      report: null,
    };
  }
  return {
    snapshotRevision: snapshot.snapshotRevision,
    status: "evaluated",
    report: evaluateRecommendationOutcomes({
      attribution: snapshot.attribution,
      minimumExposureCount: input.minimumExposureCount,
    }),
  };
}

/**
 * Produces descriptive, consent-gated behavioural summaries. These metrics
 * are not relevance labels, causal effects, satisfaction predictions or
 * evidence for ranking-weight calibration.
 */
export function evaluateRecommendationOutcomes(input: {
  readonly attribution: RecommendationOutcomeAttribution;
  readonly minimumExposureCount?: number;
}): RecommendationOutcomeEvaluationReport {
  const minimumExposureCount = input.minimumExposureCount ?? DEFAULT_MINIMUM_EXPOSURES;
  if (!Number.isInteger(minimumExposureCount) ||
      minimumExposureCount < 1 ||
      minimumExposureCount > MAXIMUM_MINIMUM_EXPOSURES) {
    throw new RangeError(`minimumExposureCount must be an integer from 1 to ${MAXIMUM_MINIMUM_EXPOSURES}`);
  }
  validateAttribution(input.attribution);

  if (input.attribution.consent === "inactive") {
    return {
      schemaVersion: 1,
      evaluationType: "descriptive-observational-outcomes",
      consent: "inactive",
      readiness: "no-consent",
      minimumExposureCount,
      exposureCount: 0,
      interactionCount: 0,
      overall: null,
      byTask: [],
      byEngineVersion: [],
      byPosition: [],
      byRetrievalSource: [],
      limitations: [
        "Recommendation-learning consent is inactive; no outcome data is evaluated.",
        "This evaluator is descriptive and observational, not a relevance, causal-effect or satisfaction evaluator.",
      ],
    };
  }

  const exposures = input.attribution.exposures;
  const exposureCount = exposures.length;
  const ready = exposureCount >= minimumExposureCount;
  return {
    schemaVersion: 1,
    evaluationType: "descriptive-observational-outcomes",
    consent: "active",
    readiness: exposureCount === 0 ? "no-exposures" : ready ? "descriptive-ready" : "below-minimum",
    minimumExposureCount,
    exposureCount,
    interactionCount: input.attribution.interactionCount,
    overall: exposureCount ? buildMetrics(exposures, minimumExposureCount) : null,
    byTask: groupBy(exposures, "task", item => item.task, minimumExposureCount),
    byEngineVersion: groupBy(exposures, "engine-version", item => item.engineVersion, minimumExposureCount),
    byPosition: groupBy(exposures, "position", item => positionBucket(item.position), minimumExposureCount),
    byRetrievalSource: groupBy(
      exposures,
      "retrieval-source",
      item => item.retrievalSources,
      minimumExposureCount,
    ),
    limitations: [
      "This report describes one local consented ledger; it has no cross-user cohort identity and cannot establish population-level effects or statistical significance.",
      "Observed outcomes are not causal evidence that rank, position or retrieval source caused an interaction.",
      "Completion, progress, opening and saving are engagement signals, not satisfaction labels.",
      "Silence, drop, not-now and already-seen are not converted into negative preference; explicit preference has its own denominator.",
      "Ratings remain on their declared scales and are not averaged across unlike scales.",
      "The exposure floor is a reporting guard, not a claim of statistical power.",
      "Retrieval-source groups overlap when an impression has multiple contributing channels; their counts and rates must not be summed.",
      "Human-labelled frozen-catalogue judgements remain separate and are required for relevance and ranking metrics.",
    ],
  };
}
