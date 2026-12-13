import type {
  FeatureEvidenceSource,
  ItemFeatureKey,
  ItemProfile,
} from "./domain/recommendation.ts";

export interface FeatureObservationSummary {
  readonly value: number;
  readonly confidence: number;
  readonly coverage: number;
  /** Weighted mean absolute deviation across distinct source references. */
  readonly disagreement: number;
  readonly observationCount: number;
  readonly sourceRefs: readonly string[];
}

export interface FeatureEvidenceSummaryDiagnostics {
  readonly acceptedObservationCount: number;
  readonly deduplicatedObservationCount: number;
  readonly multiSourceFeatureCount: number;
}

export interface FeatureEvidenceSummaryResult {
  readonly features: ReadonlyMap<ItemFeatureKey, FeatureObservationSummary>;
  readonly diagnostics: FeatureEvidenceSummaryDiagnostics;
}

type FeatureObservation = ItemProfile["features"][number];

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

function comparableValue(value: FeatureObservation["value"]): number | null {
  if (value.kind === "scaled") return value.value;
  if (value.kind === "boolean") return value.value ? 1 : 0;
  return null;
}

/**
 * Shared item-feature evidence projection for retrieval and preference matching.
 * Repeated observations with the same sourceRef contribute only their newest
 * timestamp; independent source references are confidence × coverage weighted.
 * Coverage is conservative (maximum, never summed), and disagreement remains
 * a separate signal rather than being folded into confidence.
 */
export function summariseFeatureEvidence(input: {
  readonly observations: readonly FeatureObservation[];
  readonly eligibleSources?: readonly FeatureEvidenceSource[];
  readonly excludedSources?: readonly FeatureEvidenceSource[];
  readonly minimumConfidence?: number;
  readonly minimumCoverage?: number;
}): FeatureEvidenceSummaryResult {
  const minimumConfidence = input.minimumConfidence ?? 0;
  const minimumCoverage = input.minimumCoverage ?? 0;
  assertUnit(minimumConfidence, "minimumConfidence");
  assertUnit(minimumCoverage, "minimumCoverage");
  const eligible = input.eligibleSources ? new Set(input.eligibleSources) : null;
  const excluded = new Set(input.excludedSources ?? []);
  const grouped = new Map<ItemFeatureKey, Map<string, {
    value: number;
    confidence: number;
    coverage: number;
    sourceRef: string;
    observedAt: string;
  }>>();
  let acceptedObservationCount = 0;
  let deduplicatedObservationCount = 0;

  for (const evidence of input.observations) {
    const value = comparableValue(evidence.value);
    if (
      value === null ||
      evidence.confidence < minimumConfidence ||
      evidence.coverage < minimumCoverage ||
      (eligible !== null && !eligible.has(evidence.source)) ||
      excluded.has(evidence.source)
    ) continue;
    acceptedObservationCount += 1;
    const bySource = grouped.get(evidence.feature) ?? new Map();
    const current = bySource.get(evidence.sourceRef);
    if (current) {
      deduplicatedObservationCount += 1;
      if (Date.parse(evidence.observedAt) > Date.parse(current.observedAt)) {
        bySource.set(evidence.sourceRef, {
          value,
          confidence: evidence.confidence,
          coverage: evidence.coverage,
          sourceRef: evidence.sourceRef,
          observedAt: evidence.observedAt,
        });
      }
    } else {
      bySource.set(evidence.sourceRef, {
        value,
        confidence: evidence.confidence,
        coverage: evidence.coverage,
        sourceRef: evidence.sourceRef,
        observedAt: evidence.observedAt,
      });
    }
    grouped.set(evidence.feature, bySource);
  }

  const features = new Map<ItemFeatureKey, FeatureObservationSummary>();
  let multiSourceFeatureCount = 0;
  for (const [feature, bySource] of grouped) {
    const observations = [...bySource.values()];
    const weights = observations.map(item => item.confidence * item.coverage);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    if (totalWeight <= 0) continue;
    const value = observations.reduce(
      (sum, item, index) => sum + item.value * weights[index],
      0,
    ) / totalWeight;
    const confidence = observations.reduce(
      (sum, item, index) => sum + item.confidence * weights[index],
      0,
    ) / totalWeight;
    const disagreement = observations.reduce(
      (sum, item, index) => sum + Math.abs(item.value - value) * weights[index],
      0,
    ) / totalWeight;
    if (observations.length > 1) multiSourceFeatureCount += 1;
    features.set(feature, {
      value,
      confidence,
      coverage: Math.max(...observations.map(item => item.coverage)),
      disagreement,
      observationCount: observations.length,
      sourceRefs: observations.map(item => item.sourceRef).sort(),
    });
  }

  return {
    features,
    diagnostics: {
      acceptedObservationCount,
      deduplicatedObservationCount,
      multiSourceFeatureCount,
    },
  };
}
