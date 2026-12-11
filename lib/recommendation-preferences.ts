import type {
  ItemFeatureKey,
  PreferenceEvidence,
  UserPreferenceProfile,
} from "./domain/recommendation.ts";

export interface PreferenceAggregationPolicy {
  readonly stableHalfLifeDays: number;
  readonly recentWindowDays: number;
  readonly recentHalfLifeDays: number;
  readonly sessionWindowHours: number;
  readonly ratingPositiveThreshold: number;
  readonly ratingNegativeThreshold: number;
}

export const DEFAULT_PREFERENCE_AGGREGATION_POLICY: PreferenceAggregationPolicy = {
  stableHalfLifeDays: 180,
  recentWindowDays: 30,
  recentHalfLifeDays: 7,
  sessionWindowHours: 6,
  ratingPositiveThreshold: 0.7,
  ratingNegativeThreshold: 0.3,
};

export interface FeaturePreferenceAggregate {
  readonly feature: ItemFeatureKey;
  /** Signed balance from -1 (avoid) to +1 (prefer). Null means no directional evidence. */
  readonly balance: number | null;
  readonly positiveSupport: number;
  readonly negativeSupport: number;
  readonly evidenceCount: number;
  readonly distinctItemCount: number;
  /** Weighted mean of source confidence; not a calibrated probability. */
  readonly meanEvidenceConfidence: number | null;
  readonly lastObservedAt: string | null;
}

export interface PreferenceWindowAggregate {
  readonly window: "stable" | "recent" | "session";
  readonly asOf: string;
  readonly features: readonly FeaturePreferenceAggregate[];
  readonly includedEvidenceCount: number;
  readonly ignoredNonDirectionalCount: number;
}

export interface AggregatedPreferenceProfile {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly stable: PreferenceWindowAggregate;
  readonly recent: PreferenceWindowAggregate;
  readonly session: PreferenceWindowAggregate;
}

type DirectionalEvidence = {
  readonly feature: ItemFeatureKey;
  readonly direction: "positive" | "negative";
  readonly magnitude: number;
  readonly confidence: number;
  readonly itemId: string;
  readonly occurredAt: string;
};

function assertPolicy(policy: PreferenceAggregationPolicy): void {
  for (const [key, value] of Object.entries(policy)) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new RangeError(`Preference policy ${key} must be greater than zero`);
    }
  }
  if (
    policy.ratingNegativeThreshold >= policy.ratingPositiveThreshold ||
    policy.ratingNegativeThreshold < 0 ||
    policy.ratingPositiveThreshold > 1
  ) {
    throw new RangeError("Rating thresholds must be ordered within 0..1");
  }
}

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

function ratingDirection(
  evidence: PreferenceEvidence,
  policy: PreferenceAggregationPolicy,
): { direction: "positive" | "negative"; magnitude: number } | null {
  if (evidence.event !== "explicit-rating" || !evidence.rating) return null;
  const { value, minimum, maximum } = evidence.rating;
  if (
    !Number.isFinite(value) || !Number.isFinite(minimum) ||
    !Number.isFinite(maximum) || maximum <= minimum ||
    value < minimum || value > maximum
  ) {
    throw new RangeError("Invalid explicit rating scale in preference evidence");
  }
  const normalised = (value - minimum) / (maximum - minimum);
  if (normalised >= policy.ratingPositiveThreshold) {
    return { direction: "positive", magnitude: (normalised - policy.ratingPositiveThreshold) / (1 - policy.ratingPositiveThreshold) };
  }
  if (normalised <= policy.ratingNegativeThreshold) {
    return { direction: "negative", magnitude: (policy.ratingNegativeThreshold - normalised) / policy.ratingNegativeThreshold };
  }
  return null;
}

function directionalEvidence(
  evidence: PreferenceEvidence,
  policy: PreferenceAggregationPolicy,
): DirectionalEvidence | null {
  if (!evidence.feature) return null;
  assertUnit(evidence.strength, "Preference strength");
  assertUnit(evidence.confidence, "Preference confidence");
  const rating = ratingDirection(evidence, policy);
  const direction = rating?.direction ??
    (evidence.evidenceClass === "explicit-positive" ? "positive" :
      evidence.evidenceClass === "explicit-negative" ||
      evidence.evidenceClass === "reasoned-negative" ? "negative" : null);
  if (!direction) return null;

  // Ratings retain their declared scale; all other directional evidence uses
  // the event's explicit strength. Neutral/unknown events never leak through.
  const magnitude = (rating?.magnitude ?? evidence.strength) * evidence.confidence;
  if (magnitude <= 0) return null;
  return {
    feature: evidence.feature,
    direction,
    magnitude,
    confidence: evidence.confidence,
    itemId: evidence.itemId,
    occurredAt: evidence.occurredAt,
  };
}

function decay(ageMs: number, halfLifeMs: number): number {
  return Math.pow(0.5, Math.max(0, ageMs) / halfLifeMs);
}

function aggregateWindow(
  window: PreferenceWindowAggregate["window"],
  evidence: readonly PreferenceEvidence[],
  asOfMs: number,
  policy: PreferenceAggregationPolicy,
): PreferenceWindowAggregate {
  const directional = evidence
    .map((entry) => ({ entry, signal: directionalEvidence(entry, policy) }))
    .filter((item): item is { entry: PreferenceEvidence; signal: DirectionalEvidence } => item.signal !== null)
    .filter(({ signal }) => Date.parse(signal.occurredAt) <= asOfMs);

  const groups = new Map<ItemFeatureKey, {
    positive: number;
    negative: number;
    confidenceNumerator: number;
    weight: number;
    count: number;
    items: Set<string>;
    latest: string;
  }>();

  for (const { signal } of directional) {
    const ageMs = Math.max(0, asOfMs - Date.parse(signal.occurredAt));
    const halfLifeDays = window === "recent"
      ? policy.recentHalfLifeDays
      : policy.stableHalfLifeDays;
    const weight = signal.magnitude * (
      window === "session" ? 1 : decay(ageMs, halfLifeDays * 86_400_000)
    );
    if (weight <= 0) continue;
    const group = groups.get(signal.feature) ?? {
      positive: 0, negative: 0, confidenceNumerator: 0,
      weight: 0, count: 0, items: new Set<string>(), latest: signal.occurredAt,
    };
    if (signal.direction === "positive") group.positive += weight;
    else group.negative += weight;
    group.confidenceNumerator += signal.confidence * weight;
    group.weight += weight;
    group.count += 1;
    group.items.add(signal.itemId);
    if (Date.parse(signal.occurredAt) > Date.parse(group.latest)) group.latest = signal.occurredAt;
    groups.set(signal.feature, group);
  }

  const features = [...groups.entries()]
    .map(([feature, group]): FeaturePreferenceAggregate => {
      const total = group.positive + group.negative;
      return {
        feature,
        balance: total > 0 ? (group.positive - group.negative) / total : null,
        positiveSupport: group.positive,
        negativeSupport: group.negative,
        evidenceCount: group.count,
        distinctItemCount: group.items.size,
        meanEvidenceConfidence: group.weight > 0 ? group.confidenceNumerator / group.weight : null,
        lastObservedAt: group.latest,
      };
    })
    .sort((a, b) => a.feature.localeCompare(b.feature));

  return {
    window,
    asOf: new Date(asOfMs).toISOString(),
    features,
    includedEvidenceCount: directional.filter(({ signal }) =>
      window !== "recent" || asOfMs - Date.parse(signal.occurredAt) <= policy.recentWindowDays * 86_400_000
    ).filter(({ signal }) =>
      window !== "session" || asOfMs - Date.parse(signal.occurredAt) <= policy.sessionWindowHours * 3_600_000
    ).length,
    ignoredNonDirectionalCount: evidence.length - directional.length,
  };
}

/**
 * Produce deterministic, independently decayed views of the same append-only
 * evidence. No score weights are learned or implied here.
 */
export function aggregatePreferenceEvidence(input: {
  readonly evidence: readonly PreferenceEvidence[];
  readonly asOf: string;
  readonly policy?: PreferenceAggregationPolicy;
}): AggregatedPreferenceProfile {
  const asOfMs = Date.parse(input.asOf);
  if (!Number.isFinite(asOfMs)) throw new TypeError("asOf must be a valid timestamp");
  const policy = input.policy ?? DEFAULT_PREFERENCE_AGGREGATION_POLICY;
  assertPolicy(policy);

  const eventIds = new Set<string>();
  for (const evidence of input.evidence) {
    if (eventIds.has(evidence.sourceEventId)) {
      throw new TypeError(`Duplicate preference sourceEventId: ${evidence.sourceEventId}`);
    }
    eventIds.add(evidence.sourceEventId);
    if (!Number.isFinite(Date.parse(evidence.occurredAt))) {
      throw new TypeError("Preference evidence contains an invalid occurredAt timestamp");
    }
  }

  const stableInput = input.evidence.filter((entry) =>
    Date.parse(entry.occurredAt) <= asOfMs
  );
  const recentInput = stableInput.filter((entry) =>
    asOfMs - Date.parse(entry.occurredAt) <= policy.recentWindowDays * 86_400_000
  );
  const sessionInput = stableInput.filter((entry) =>
    asOfMs - Date.parse(entry.occurredAt) <= policy.sessionWindowHours * 3_600_000
  );

  return {
    schemaVersion: 1,
    generatedAt: new Date(asOfMs).toISOString(),
    stable: aggregateWindow("stable", stableInput, asOfMs, policy),
    recent: aggregateWindow("recent", recentInput, asOfMs, policy),
    session: aggregateWindow("session", sessionInput, asOfMs, policy),
  };
}

/** Compatibility projection only; never treat aggregate confidence as calibration. */
export function toUserPreferenceProfile(
  aggregated: AggregatedPreferenceProfile,
): Pick<UserPreferenceProfile, "schemaVersion" | "stableEvidence" | "recentEvidence" | "sessionEvidence" | "clusters" | "dimensionCoverage" | "generatedAt"> {
  const coverage = new Map<ItemFeatureKey, { count: number; confidence: number; last: string | null }>();
  for (const item of aggregated.stable.features) {
    coverage.set(item.feature, {
      count: item.evidenceCount,
      confidence: item.meanEvidenceConfidence ?? 0,
      last: item.lastObservedAt,
    });
  }
  return {
    schemaVersion: 1,
    stableEvidence: [],
    recentEvidence: [],
    sessionEvidence: [],
    clusters: [],
    dimensionCoverage: [...coverage.entries()].map(([feature, value]) => ({
      feature,
      evidenceCount: value.count,
      confidence: value.confidence,
      lastObservedAt: value.last,
    })),
    generatedAt: aggregated.generatedAt,
  };
}
