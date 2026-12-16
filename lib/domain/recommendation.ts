import { parseCanonicalAnimeId, type CanonicalAnimeId } from "./anime-identity.ts";

/**
 * Controlled semantic vocabulary. Extend deliberately and version taxonomy
 * changes; never silently reinterpret an existing key.
 */
export const ITEM_FEATURES = {
  narrative: [
    "mystery-density",
    "world-building",
    "character-focus",
    "political-complexity",
    "stakes",
    "episodic-structure",
    "serialised-structure",
    "fantasy-setting",
    "adventure-structure",
    "character-growth",
    "skill-progression",
  ],
  emotional: [
    "humour",
    "warmth",
    "melancholy",
    "hope",
    "tension",
    "wonder",
    "romance",
    "darkness",
    "humour-prominence",
    "grimness-prominence",
  ],
  experience: [
    "action-intensity",
    "pacing",
    "cognitive-load",
    "spectacle",
    "dialogue-density",
    "atmosphere",
  ],
  relationship: [
    "chemistry",
    "ensemble-focus",
    "rivalry",
    "found-family",
    "relationship-progression",
    "party-dynamics",
  ],
  production: [
    "visual-style",
    "soundtrack-emphasis",
    "adaptation-type",
  ],
} as const;

export type FeatureDimension = keyof typeof ITEM_FEATURES;
export type ItemFeatureKey = (typeof ITEM_FEATURES)[FeatureDimension][number];

export type InterpretedFeatureValue =
  | { readonly kind: "scaled"; readonly value: number; readonly scale: "0-1" }
  | { readonly kind: "categorical"; readonly value: string }
  | { readonly kind: "boolean"; readonly value: boolean };

export type FeatureEvidenceSource =
  | "provider-tag"
  | "synopsis-rule"
  | "structured-metadata"
  | "human-annotation"
  | "derived-rule";

export interface InterpretedFeatureEvidence {
  readonly feature: ItemFeatureKey;
  readonly dimension: FeatureDimension;
  readonly value: InterpretedFeatureValue;
  /** Confidence in the interpretation, not a probability of user preference. */
  readonly confidence: number;
  /** Fraction of the relevant evidence/search space actually observed. */
  readonly coverage: number;
  readonly source: FeatureEvidenceSource;
  readonly sourceRef: string;
  readonly observedAt: string;
  readonly ruleVersion: string;
  readonly evidenceSpan?: string;
}

export type CatalogueFactValue = string | number | boolean;

export interface ObservedCatalogueFact {
  readonly field: string;
  readonly value: CatalogueFactValue;
  readonly source: string;
  readonly sourceRef: string;
  readonly observedAt: string;
  readonly retrievedAt: string;
  readonly freshness: "current" | "stale" | "unknown";
}

export type AnimeRelationshipType =
  | "sequel"
  | "prequel"
  | "parent"
  | "side-story"
  | "alternative-version"
  | "adaptation"
  | "spin-off"
  | "same-franchise"
  | "shared-universe";

export interface AnimeRelationshipEvidence {
  readonly target: CanonicalAnimeId;
  readonly relation: AnimeRelationshipType;
  readonly source: string;
  readonly sourceRef: string;
  readonly confidence: number;
  readonly observedAt: string;
  readonly conflict: boolean;
}

export interface ItemProfile {
  readonly schemaVersion: 1;
  readonly canonicalId: CanonicalAnimeId;
  readonly facts: readonly ObservedCatalogueFact[];
  readonly features: readonly InterpretedFeatureEvidence[];
  readonly relationships: readonly AnimeRelationshipEvidence[];
  readonly profileUpdatedAt: string;
}

export type PreferenceEventType =
  | "explicit-like"
  | "explicit-dislike"
  | "explicit-rating"
  | "reason-feedback"
  | "save"
  | "start"
  | "progress"
  | "complete"
  | "rewatch"
  | "drop"
  | "impression"
  | "open"
  | "not-now"
  | "already-seen";

export type PreferenceDirection = "positive" | "negative" | "neutral" | "unknown";

export type PreferenceEvidenceClass =
  | "explicit-positive"
  | "explicit-negative"
  | "explicit-rating"
  | "reasoned-negative"
  | "intent"
  | "consumption"
  | "exposure"
  | "temporary-suppression"
  | "library-correction"
  | "unknown";

export type PreferenceReasonCode =
  | "too-slow"
  | "too-fast"
  | "not-enough-action"
  | "not-enough-romance"
  | "poor-chemistry"
  | "too-dark"
  | "too-light"
  | "confusing"
  | "not-interested"
  | "wrong-time"
  | "schedule"
  | "other";

export interface ExplicitRatingValue {
  readonly value: number;
  readonly minimum: number;
  readonly maximum: number;
}

export interface PreferenceEvidence {
  readonly itemId: CanonicalAnimeId;
  readonly feature: ItemFeatureKey | null;
  readonly event: PreferenceEventType;
  readonly direction: PreferenceDirection;
  readonly evidenceClass: PreferenceEvidenceClass;
  readonly reason?: PreferenceReasonCode;
  readonly rating?: ExplicitRatingValue;
  readonly strength: number;
  readonly confidence: number;
  readonly occurredAt: string;
  readonly sourceEventId: string;
}

export interface PreferenceCluster {
  readonly id: string;
  readonly label: string;
  readonly features: readonly {
    readonly feature: ItemFeatureKey;
    readonly direction: "prefer" | "avoid";
    readonly strength: number;
    readonly evidenceCount: number;
    readonly confidence: number;
  }[];
  /** Number of distinct positively liked titles supporting every cluster feature. */
  readonly supportingItemCount: number;
  /** Exact positive-like events selected as the cluster's supporting item evidence. */
  readonly supportingEventIds?: readonly string[];
  /** Mean pairwise Jaccard overlap across the cluster's feature sets. */
  readonly cohesion: number;
  readonly lastActiveAt: string;
}

export interface PreferenceDimensionCoverage {
  readonly feature: ItemFeatureKey;
  readonly evidenceCount: number;
  readonly confidence: number;
  readonly lastObservedAt: string | null;
}

export interface UserPreferenceProfile {
  readonly schemaVersion: 1;
  readonly stableEvidence: readonly PreferenceEvidence[];
  readonly recentEvidence: readonly PreferenceEvidence[];
  readonly sessionEvidence: readonly PreferenceEvidence[];
  readonly clusters: readonly PreferenceCluster[];
  readonly dimensionCoverage: readonly PreferenceDimensionCoverage[];
  readonly generatedAt: string;
}

export type RecommendationTask =
  | "for_you"
  | "tonight"
  | "similar_to_title"
  | "because_you_liked"
  | "hidden_gems"
  | "franchise_next"
  | "mood";

export type AnimeFormat =
  | "TV"
  | "TV_SHORT"
  | "MOVIE"
  | "SPECIAL"
  | "OVA"
  | "ONA"
  | "MUSIC"
  | "MANGA";

export interface RecommendationHardConstraints {
  readonly formats?: readonly AnimeFormat[];
  readonly maxEpisodes?: number;
  readonly maxRuntimeMinutes?: number;
  readonly releaseYearFrom?: number;
  readonly releaseYearTo?: number;
  readonly languages?: readonly string[];
  readonly dubRequired?: boolean;
  /** Require a title whose release has actually begun. Unknown status fails closed. */
  readonly releasedOnly?: boolean;
  readonly excludedContentTags?: readonly string[];
  readonly availability?: {
    readonly region: string;
    readonly providerIds?: readonly string[];
    /** Only verified, fresh availability may satisfy this constraint. */
    readonly verifiedOnly: true;
  };
}

export interface RecommendationFeatureTarget {
  readonly feature: ItemFeatureKey;
  readonly direction: "prefer" | "avoid";
  readonly importance: "normal" | "strong";
}

export interface RecommendationRequest {
  readonly task: RecommendationTask;
  readonly anchorIds?: readonly CanonicalAnimeId[];
  readonly hardConstraints?: RecommendationHardConstraints;
  readonly featureTargets?: readonly RecommendationFeatureTarget[];
  readonly novelty?: "low" | "balanced" | "high";
  readonly limit: number;
  readonly requestId: string;
  readonly requestedAt: string;
}

export type PreferenceSignalInterpretation = {
  readonly evidenceClass: PreferenceEvidenceClass;
  readonly direction: PreferenceDirection;
};

/** Classify an event without inventing satisfaction from browsing or completion. */
export function classifyPreferenceEvent(input: {
  event: PreferenceEventType;
  reason?: PreferenceReasonCode;
}): PreferenceSignalInterpretation {
  switch (input.event) {
    case "explicit-like":
      return { evidenceClass: "explicit-positive", direction: "positive" };
    case "explicit-dislike":
      return { evidenceClass: "explicit-negative", direction: "negative" };
    case "explicit-rating":
      return { evidenceClass: "explicit-rating", direction: "unknown" };
    case "reason-feedback":
      return input.reason
        ? { evidenceClass: "reasoned-negative", direction: "negative" }
        : { evidenceClass: "unknown", direction: "unknown" };
    case "drop":
      return input.reason
        ? { evidenceClass: "reasoned-negative", direction: "negative" }
        : { evidenceClass: "unknown", direction: "unknown" };
    case "save":
      return { evidenceClass: "intent", direction: "neutral" };
    case "start":
    case "progress":
    case "complete":
    case "rewatch":
      return { evidenceClass: "consumption", direction: "neutral" };
    case "impression":
    case "open":
      return { evidenceClass: "exposure", direction: "unknown" };
    case "not-now":
      return { evidenceClass: "temporary-suppression", direction: "unknown" };
    case "already-seen":
      return { evidenceClass: "library-correction", direction: "unknown" };
  }
}

function assertUnitInterval(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

function assertTimestamp(value: string, label: string): void {
  if (!Number.isFinite(Date.parse(value))) {
    throw new TypeError(`${label} must be a valid timestamp`);
  }
}

export function createInterpretedFeatureEvidence(
  input: InterpretedFeatureEvidence,
): InterpretedFeatureEvidence {
  const validFeatures = ITEM_FEATURES[input.dimension] as readonly string[];
  if (!validFeatures.includes(input.feature)) {
    throw new TypeError(`Feature ${input.feature} does not belong to dimension ${input.dimension}`);
  }
  assertUnitInterval(input.confidence, "Feature confidence");
  assertUnitInterval(input.coverage, "Feature coverage");
  assertTimestamp(input.observedAt, "Feature observedAt");
  if (!input.sourceRef.trim() || !input.ruleVersion.trim()) {
    throw new TypeError("Feature evidence requires sourceRef and ruleVersion");
  }
  if (
    input.value.kind === "scaled" &&
    (!Number.isFinite(input.value.value) ||
      input.value.value < 0 ||
      input.value.value > 1)
  ) {
    throw new RangeError("Scaled feature value must be between 0 and 1");
  }
  return { ...input };
}

export function createPreferenceEvidence(
  input: Omit<PreferenceEvidence, "evidenceClass" | "direction"> & {
    readonly direction?: PreferenceDirection;
  },
): PreferenceEvidence {
  assertUnitInterval(input.strength, "Preference strength");
  assertUnitInterval(input.confidence, "Preference confidence");
  assertTimestamp(input.occurredAt, "Preference occurredAt");
  if (input.event === "explicit-rating") {
    if (!input.rating ||
        !Number.isFinite(input.rating.value) ||
        !Number.isFinite(input.rating.minimum) ||
        !Number.isFinite(input.rating.maximum) ||
        input.rating.minimum >= input.rating.maximum ||
        input.rating.value < input.rating.minimum ||
        input.rating.value > input.rating.maximum) {
      throw new RangeError("Explicit rating requires a value within a valid declared scale");
    }
  } else if (input.rating) {
    throw new TypeError("Rating values are only valid for explicit-rating events");
  }
  if (input.event === "reason-feedback" && !input.reason) {
    throw new TypeError("Reason feedback requires a reason code");
  }
  if (input.reason && input.event !== "drop" && input.event !== "reason-feedback") {
    throw new TypeError("Reason codes are only valid for drop or reason-feedback events");
  }
  if (!input.sourceEventId.trim()) {
    throw new TypeError("Preference evidence requires a source event ID");
  }
  const interpreted = classifyPreferenceEvent({
    event: input.event,
    reason: input.reason,
  });
  if (input.direction && input.direction !== interpreted.direction) {
    throw new TypeError("Preference direction conflicts with event semantics");
  }
  return {
    ...input,
    direction: interpreted.direction,
    evidenceClass: interpreted.evidenceClass,
  };
}

export function validateRecommendationRequest(
  request: RecommendationRequest,
): RecommendationRequest {
  if (!Number.isInteger(request.limit) || request.limit < 1 || request.limit > 100) {
    throw new RangeError("Recommendation limit must be an integer from 1 to 100");
  }
  assertTimestamp(request.requestedAt, "Request requestedAt");
  if (!request.requestId.trim()) {
    throw new TypeError("Recommendation request requires a request ID");
  }
  if (
    (request.task === "similar_to_title" || request.task === "because_you_liked") &&
    !request.anchorIds?.length
  ) {
    throw new TypeError(`${request.task} requires at least one canonical anchor ID`);
  }
  const constraints = request.hardConstraints;
  if (constraints?.maxEpisodes !== undefined &&
      (!Number.isInteger(constraints.maxEpisodes) || constraints.maxEpisodes < 1)) {
    throw new RangeError("maxEpisodes must be a positive integer");
  }
  if (constraints?.maxRuntimeMinutes !== undefined &&
      (!Number.isInteger(constraints.maxRuntimeMinutes) || constraints.maxRuntimeMinutes < 1)) {
    throw new RangeError("maxRuntimeMinutes must be a positive integer");
  }
  if (constraints?.releaseYearFrom !== undefined &&
      constraints?.releaseYearTo !== undefined &&
      constraints.releaseYearFrom > constraints.releaseYearTo) {
    throw new RangeError("releaseYearFrom cannot exceed releaseYearTo");
  }
  return request;
}


/** Validate a complete item profile before it enters a retrieval index. */
export function validateItemProfile(profile: ItemProfile): ItemProfile {
  if (profile.schemaVersion !== 1) throw new TypeError("Unsupported item profile schema version");
  if (!parseCanonicalAnimeId(profile.canonicalId)) throw new TypeError("Item profile requires a valid Nexus canonical ID");
  assertTimestamp(profile.profileUpdatedAt, "Item profile profileUpdatedAt");
  if (!Array.isArray(profile.facts) || !Array.isArray(profile.features) || !Array.isArray(profile.relationships)) {
    throw new TypeError("Item profile facts, features and relationships must be arrays");
  }

  for (const fact of profile.facts) {
    if (!fact.field.trim() || !fact.source.trim() || !fact.sourceRef.trim()) {
      throw new TypeError("Catalogue facts require field and source provenance");
    }
    assertTimestamp(fact.observedAt, "Catalogue fact observedAt");
    assertTimestamp(fact.retrievedAt, "Catalogue fact retrievedAt");
  }

  const featureKeys = new Set<string>();
  for (const feature of profile.features) {
    createInterpretedFeatureEvidence(feature);
    const key = `${feature.feature}|${feature.source}|${feature.sourceRef}|${feature.observedAt}`;
    if (featureKeys.has(key)) throw new TypeError("Duplicate feature evidence observation");
    featureKeys.add(key);
  }

  const relationshipKeys = new Set<string>();
  for (const relationship of profile.relationships) {
    if (!parseCanonicalAnimeId(relationship.target)) {
      throw new TypeError("Anime relationship target must be a valid canonical ID");
    }
    if (relationship.target === profile.canonicalId) {
      throw new TypeError("An anime cannot have a relationship to itself");
    }
    assertUnitInterval(relationship.confidence, "Relationship confidence");
    assertTimestamp(relationship.observedAt, "Relationship observedAt");
    if (!relationship.source.trim() || !relationship.sourceRef.trim()) {
      throw new TypeError("Anime relationship requires source provenance");
    }
    const key = `${relationship.target}|${relationship.relation}|${relationship.sourceRef}`;
    if (relationshipKeys.has(key)) throw new TypeError("Duplicate anime relationship evidence");
    relationshipKeys.add(key);
  }
  return profile;
}

/** Validate preference snapshots while allowing the same event in overlapping time horizons. */
export function validateUserPreferenceProfile(profile: UserPreferenceProfile): UserPreferenceProfile {
  if (profile.schemaVersion !== 1) throw new TypeError("Unsupported user preference profile schema version");
  assertTimestamp(profile.generatedAt, "Preference profile generatedAt");

  for (const [windowName, evidenceList] of [
    ["stable", profile.stableEvidence],
    ["recent", profile.recentEvidence],
    ["session", profile.sessionEvidence],
  ] as const) {
    if (!Array.isArray(evidenceList)) throw new TypeError(`${windowName} evidence must be an array`);
    const eventIds = new Set<string>();
    for (const evidence of evidenceList) {
      const rebuilt = createPreferenceEvidence({ ...evidence, direction: evidence.direction });
      if (rebuilt.evidenceClass !== evidence.evidenceClass) {
        throw new TypeError(`${windowName} evidence class conflicts with its source event`);
      }
      if (eventIds.has(evidence.sourceEventId)) {
        throw new TypeError(`Duplicate preference event in ${windowName} evidence`);
      }
      eventIds.add(evidence.sourceEventId);
    }
  }

  if (!Array.isArray(profile.clusters) || !Array.isArray(profile.dimensionCoverage)) {
    throw new TypeError("Preference clusters and dimension coverage must be arrays");
  }
  const clusterIds = new Set<string>();
  for (const cluster of profile.clusters) {
    if (!cluster.id.trim() || !cluster.label.trim()) throw new TypeError("Preference clusters require an ID and label");
    if (clusterIds.has(cluster.id)) throw new TypeError("Preference cluster IDs must be unique");
    clusterIds.add(cluster.id);
    assertTimestamp(cluster.lastActiveAt, "Preference cluster lastActiveAt");
    if (!Number.isInteger(cluster.supportingItemCount) || cluster.supportingItemCount < 2) {
      throw new RangeError("Preference cluster requires at least two supporting items");
    }
    if (cluster.supportingEventIds !== undefined &&
        (!Array.isArray(cluster.supportingEventIds) ||
          cluster.supportingEventIds.length !== cluster.supportingItemCount ||
          cluster.supportingEventIds.some((id: string) => typeof id !== "string" || !id.trim()) ||
          new Set(cluster.supportingEventIds).size !== cluster.supportingEventIds.length)) {
      throw new TypeError("Preference cluster supportingEventIds must uniquely identify every supporting item");
    }
    assertUnitInterval(cluster.cohesion, "Preference cluster cohesion");
    const features = new Set<ItemFeatureKey>();
    for (const feature of cluster.features) {
      if (features.has(feature.feature)) throw new TypeError("A cluster cannot repeat a feature");
      features.add(feature.feature);
      assertUnitInterval(feature.strength, "Cluster feature strength");
      assertUnitInterval(feature.confidence, "Cluster feature confidence");
      if (!Number.isInteger(feature.evidenceCount) || feature.evidenceCount < 1) {
        throw new RangeError("Cluster feature evidenceCount must be a positive integer");
      }
    }
  }

  const coverageFeatures = new Set<ItemFeatureKey>();
  for (const coverage of profile.dimensionCoverage) {
    if (coverageFeatures.has(coverage.feature)) throw new TypeError("Preference dimension coverage must be unique per feature");
    coverageFeatures.add(coverage.feature);
    if (!Number.isInteger(coverage.evidenceCount) || coverage.evidenceCount < 0) {
      throw new RangeError("Preference dimension evidenceCount must be a non-negative integer");
    }
    assertUnitInterval(coverage.confidence, "Preference dimension confidence");
    if (coverage.lastObservedAt !== null) assertTimestamp(coverage.lastObservedAt, "Preference dimension lastObservedAt");
  }
  return profile;
}
