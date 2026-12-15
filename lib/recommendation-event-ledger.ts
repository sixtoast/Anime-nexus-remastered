import {
  createPreferenceEvidence,
  ITEM_FEATURES,
  type ItemFeatureKey,
  type PreferenceEvidence,
  type PreferenceEventType,
  type PreferenceReasonCode,
  type RecommendationTask,
  type ExplicitRatingValue,
} from "./domain/recommendation.ts";
import { parseCanonicalAnimeId, type CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { CandidateRetrievalChannel } from "./recommendation-retrieval.ts";

export interface RecommendationLedgerEventBase {
  readonly schemaVersion: 1;
  readonly eventId: string;
  readonly occurredAt: string;
  readonly recordedAt: string;
}

export interface RecommendationConsentEvent extends RecommendationLedgerEventBase {
  readonly kind: "consent";
  readonly scope: "recommendation-learning";
  readonly action: "granted" | "withdrawn";
  readonly policyVersion: string;
}

export interface RecommendationImpressionEvent extends RecommendationLedgerEventBase {
  readonly kind: "impression";
  readonly impressionId: string;
  readonly recommendationSetId: string;
  readonly requestId: string;
  readonly itemId: CanonicalAnimeId;
  readonly task: RecommendationTask;
  /** Rank before list-level reordering, when available. */
  readonly rank: number | null;
  /** Zero-based position actually presented to the user. */
  readonly position: number;
  readonly engineVersion: string;
  readonly retrievalSources: readonly CandidateRetrievalChannel[];
  /** Null/omitted means visibility duration was not measured. */
  readonly visibleDurationMs?: number | null;
}

export type RecommendationInteractionAction =
  | "open"
  | "save"
  | "start"
  | "progress"
  | "complete"
  | "rewatch"
  | "drop"
  | "explicit-rating"
  | "like"
  | "dislike"
  | "reason-feedback"
  | "not-now"
  | "already-seen";

export interface RecommendationInteractionEvent extends RecommendationLedgerEventBase {
  readonly kind: "interaction";
  readonly action: RecommendationInteractionAction;
  readonly itemId: CanonicalAnimeId;
  /** Links the action to the exact exposure; absent for standalone library actions. */
  readonly impressionId?: string;
  readonly feature?: ItemFeatureKey | null;
  readonly reason?: PreferenceReasonCode;
  readonly rating?: ExplicitRatingValue;
  /** 0..1 progress fraction, only for progress events. */
  readonly progressFraction?: number;
}

export interface RecommendationEventRetraction extends RecommendationLedgerEventBase {
  readonly kind: "retraction";
  readonly targetEventId: string;
  readonly reason: "user-correction" | "undo";
}

export type RecommendationLedgerEvent =
  | RecommendationConsentEvent
  | RecommendationImpressionEvent
  | RecommendationInteractionEvent
  | RecommendationEventRetraction;

export interface RecommendationEventLedger {
  readonly schemaVersion: 1;
  readonly events: readonly RecommendationLedgerEvent[];
}

export interface RecommendationLedgerPurgeReceipt {
  readonly schemaVersion: 1;
  readonly erasedAt: string;
  readonly removedEventCount: number;
}

const RETRIEVAL_CHANNELS: readonly CandidateRetrievalChannel[] = [
  "preference-profile", "explicit-feature-target", "item-neighbour", "lexical", "relationship-graph",
];

const TASKS: readonly RecommendationTask[] = [
  "for_you", "tonight", "similar_to_title", "because_you_liked",
  "hidden_gems", "franchise_next", "mood",
];

const REASONS: readonly PreferenceReasonCode[] = [
  "too-slow", "too-fast", "not-enough-action", "not-enough-romance",
  "poor-chemistry", "too-dark", "too-light", "confusing",
  "not-interested", "wrong-time", "schedule", "other",
];

const INTERACTION_TO_PREFERENCE_EVENT: Record<
  RecommendationInteractionAction,
  PreferenceEventType
> = {
  open: "open",
  save: "save",
  start: "start",
  progress: "progress",
  complete: "complete",
  rewatch: "rewatch",
  drop: "drop",
  "explicit-rating": "explicit-rating",
  like: "explicit-like",
  dislike: "explicit-dislike",
  "reason-feedback": "reason-feedback",
  "not-now": "not-now",
  "already-seen": "already-seen",
};

function assertNonEmpty(value: string, label: string, maxLength = 256): void {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new TypeError(`${label} must be a non-empty string of at most ${maxLength} characters`);
  }
}

function assertCanonicalTimestamp(value: string, label: string): void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError(`${label} must be a canonical ISO timestamp`);
  }
}

function assertUnitInterval(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be between 0 and 1`);
  }
}

function assertRating(rating: ExplicitRatingValue): void {
  if (
    !Number.isFinite(rating.value) ||
    !Number.isFinite(rating.minimum) ||
    !Number.isFinite(rating.maximum) ||
    rating.minimum >= rating.maximum ||
    rating.value < rating.minimum ||
    rating.value > rating.maximum
  ) {
    throw new RangeError("Rating must fit within its declared scale");
  }
}

function validateBase(event: RecommendationLedgerEventBase): void {
  if (event.schemaVersion !== 1) throw new TypeError("Unsupported recommendation event schema");
  assertNonEmpty(event.eventId, "eventId", 128);
  assertCanonicalTimestamp(event.occurredAt, "occurredAt");
  assertCanonicalTimestamp(event.recordedAt, "recordedAt");
}

export function validateRecommendationLedgerEvent(
  event: RecommendationLedgerEvent,
): RecommendationLedgerEvent {
  validateBase(event);
  if (event.kind === "consent") {
    if (event.scope !== "recommendation-learning") throw new TypeError("Unsupported consent scope");
    if (event.action !== "granted" && event.action !== "withdrawn") {
      throw new TypeError("Invalid recommendation-learning consent action");
    }
    assertNonEmpty(event.policyVersion, "policyVersion", 64);
    return event;
  }
  if (event.kind === "retraction") {
    assertNonEmpty(event.targetEventId, "targetEventId", 128);
    if (event.targetEventId === event.eventId) throw new TypeError("An event cannot retract itself");
    if (event.reason !== "user-correction" && event.reason !== "undo") {
      throw new TypeError("Invalid retraction reason");
    }
    return event;
  }
  if (!parseCanonicalAnimeId(event.itemId)) throw new TypeError("Event requires a canonical anime ID");

  if (event.kind === "impression") {
    if (!TASKS.includes(event.task)) throw new TypeError("Unsupported recommendation task");
    if (!Array.isArray(event.retrievalSources)) throw new TypeError("retrievalSources must be an array");
    assertNonEmpty(event.impressionId, "impressionId", 128);
    assertNonEmpty(event.recommendationSetId, "recommendationSetId", 128);
    assertNonEmpty(event.requestId, "requestId", 128);
    assertNonEmpty(event.engineVersion, "engineVersion", 64);
    if (event.rank !== null && (!Number.isInteger(event.rank) || event.rank < 1)) throw new RangeError("rank must be null or a positive integer");
    if (!Number.isInteger(event.position) || event.position < 0) throw new RangeError("position must be a non-negative integer");
    if (new Set(event.retrievalSources).size !== event.retrievalSources.length) {
      throw new TypeError("retrievalSources must be unique");
    }
    for (const source of event.retrievalSources) {
      if (!RETRIEVAL_CHANNELS.includes(source)) throw new TypeError("Unsupported retrieval source");
    }
    if (event.visibleDurationMs !== undefined && event.visibleDurationMs !== null &&
        (!Number.isFinite(event.visibleDurationMs) || event.visibleDurationMs < 0)) {
      throw new RangeError("visibleDurationMs must be non-negative");
    }
    return event;
  }

  if (!Object.prototype.hasOwnProperty.call(INTERACTION_TO_PREFERENCE_EVENT, event.action)) {
    throw new TypeError("Unsupported recommendation interaction action");
  }
  if (event.impressionId !== undefined) assertNonEmpty(event.impressionId, "impressionId", 128);
  if (event.feature !== undefined && event.feature !== null &&
      !Object.values(ITEM_FEATURES).some(features => (features as readonly string[]).includes(event.feature as string))) {
    throw new TypeError("Unsupported preference feature");
  }
  if (event.reason !== undefined && !REASONS.includes(event.reason)) {
    throw new TypeError("Unsupported feedback reason");
  }
  if (event.action === "reason-feedback" && !event.reason) {
    throw new TypeError("Reason feedback requires a reason code");
  }
  if (event.reason !== undefined && event.action !== "drop" && event.action !== "reason-feedback") {
    throw new TypeError("Reason codes are only valid for drop or reason-feedback actions");
  }
  if (event.action === "explicit-rating") {
    if (!event.rating) throw new TypeError("Explicit rating requires a declared rating scale");
    assertRating(event.rating);
  } else if (event.rating !== undefined) {
    throw new TypeError("Rating values are only valid for explicit-rating actions");
  }
  if (event.action === "progress") {
    if (event.progressFraction === undefined) throw new TypeError("Progress events require progressFraction");
    assertUnitInterval(event.progressFraction, "progressFraction");
  } else if (event.progressFraction !== undefined) {
    throw new TypeError("progressFraction is only valid for progress events");
  }
  return event;
}

export function createEmptyRecommendationEventLedger(): RecommendationEventLedger {
  return { schemaVersion: 1, events: [] };
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, child]) => child !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

function latestConsent(
  events: readonly RecommendationLedgerEvent[],
): RecommendationConsentEvent | null {
  return events
    .filter((event): event is RecommendationConsentEvent => event.kind === "consent")
    .sort((left, right) =>
      Date.parse(right.recordedAt) - Date.parse(left.recordedAt) ||
      right.eventId.localeCompare(left.eventId),
    )[0] ?? null;
}

function cloneEvent(event: RecommendationLedgerEvent): RecommendationLedgerEvent {
  if (event.kind === "impression") {
    return { ...event, retrievalSources: [...event.retrievalSources] };
  }
  if (event.kind === "interaction" && event.rating) {
    return { ...event, rating: { ...event.rating } };
  }
  return { ...event };
}

/**
 * Append an immutable event. Repeating the same event ID and payload is an
 * idempotent no-op; reusing an ID for different content is a hard error.
 */
export function appendRecommendationLedgerEvent(
  ledger: RecommendationEventLedger,
  input: RecommendationLedgerEvent,
): RecommendationEventLedger {
  validateRecommendationLedgerEvent(input);
  const existing = ledger.events.find(event => event.eventId === input.eventId);
  if (existing) {
    if (canonicalJson(existing) !== canonicalJson(input)) {
      throw new TypeError("eventId already exists with a different payload");
    }
    return ledger;
  }

  if (input.kind === "consent") {
    return { schemaVersion: 1, events: [...ledger.events, cloneEvent(input)] };
  }

  const consent = latestConsent(ledger.events);
  if (!consent || consent.action !== "granted" ||
      Date.parse(consent.recordedAt) > Date.parse(input.recordedAt) ||
      Date.parse(consent.occurredAt) > Date.parse(input.occurredAt)) {
    throw new Error("Recommendation-learning consent must be active before recording this event");
  }

  if (input.kind === "impression") {
    if (ledger.events.some(event => event.kind === "impression" && event.impressionId === input.impressionId)) {
      throw new TypeError("impressionId must be unique; repeated exposures need new impression IDs");
    }
    const sameSet = ledger.events.filter(event =>
      event.kind === "impression" && event.recommendationSetId === input.recommendationSetId,
    );
    if (sameSet.some(event =>
      event.kind === "impression" &&
      (event.requestId !== input.requestId || event.task !== input.task || event.engineVersion !== input.engineVersion),
    )) {
      throw new TypeError("A recommendation set cannot mix requests, tasks or engine versions");
    }
    if (sameSet.some(event => event.kind === "impression" &&
      (event.position === input.position || (input.rank !== null && event.rank === input.rank)))) {
      throw new TypeError("Recommendation set positions and pre-optimisation ranks must be unique");
    }
  } else if (input.kind === "interaction" && input.impressionId) {
    const impression = ledger.events.find((event): event is RecommendationImpressionEvent =>
      event.kind === "impression" && event.impressionId === input.impressionId,
    );
    if (!impression) throw new TypeError("Linked impression does not exist in this ledger");
    if (ledger.events.some(event =>
      event.kind === "retraction" && event.targetEventId === impression.eventId,
    )) throw new TypeError("Cannot link an interaction to a retracted impression");
    if (impression.itemId !== input.itemId) throw new TypeError("Interaction item does not match its linked impression");
    if (Date.parse(input.occurredAt) < Date.parse(impression.occurredAt)) {
      throw new TypeError("Interaction cannot occur before its linked impression");
    }
  } else if (input.kind === "retraction") {
    const target = ledger.events.find(event => event.eventId === input.targetEventId);
    if (!target || target.kind === "consent" || target.kind === "retraction") {
      throw new TypeError("Retraction target must be an existing recommendation or interaction event");
    }
    if (Date.parse(input.occurredAt) < Date.parse(target.occurredAt)) {
      throw new TypeError("Retraction cannot occur before its target event");
    }
    if (ledger.events.some(event => event.kind === "retraction" && event.targetEventId === input.targetEventId)) {
      throw new TypeError("Target event has already been retracted");
    }
  }

  return { schemaVersion: 1, events: [...ledger.events, cloneEvent(input)] };
}

/** Returns the current consent state without mutating the event history. */
export function hasRecommendationLearningConsent(
  ledger: RecommendationEventLedger,
): boolean {
  return latestConsent(ledger.events)?.action === "granted";
}

/**
 * Corrections are append-only: source events remain intact and retractions
 * remove their effect from derived projections.
 */
export function getEffectiveRecommendationEvents(
  ledger: RecommendationEventLedger,
): readonly Exclude<RecommendationLedgerEvent, RecommendationEventRetraction>[] {
  const retracted = new Set(
    ledger.events
      .filter((event): event is RecommendationEventRetraction => event.kind === "retraction")
      .map(event => event.targetEventId),
  );
  const retractedImpressions = new Set(
    ledger.events
      .filter((event): event is RecommendationImpressionEvent =>
        event.kind === "impression" && retracted.has(event.eventId),
      )
      .map(event => event.impressionId),
  );
  return ledger.events.filter((event): event is Exclude<
    RecommendationLedgerEvent, RecommendationEventRetraction
  > => event.kind !== "retraction" &&
    !retracted.has(event.eventId) &&
    !(event.kind === "interaction" && event.impressionId && retractedImpressions.has(event.impressionId)));
}

export function projectRecommendationLedgerToPreferenceEvidence(
  ledger: RecommendationEventLedger,
): readonly PreferenceEvidence[] {
  if (!hasRecommendationLearningConsent(ledger)) return [];
  return getEffectiveRecommendationEvents(ledger).flatMap(event => {
    if (event.kind === "consent") return [];
    if (event.kind === "impression") {
      return [createPreferenceEvidence({
        itemId: event.itemId,
        feature: null,
        event: "impression",
        strength: 1,
        confidence: 1,
        occurredAt: event.occurredAt,
        sourceEventId: event.eventId,
      })];
    }
    const mappedEvent = INTERACTION_TO_PREFERENCE_EVENT[event.action];
    return [createPreferenceEvidence({
      itemId: event.itemId,
      feature: event.feature ?? null,
      event: mappedEvent,
      ...(event.reason ? { reason: event.reason } : {}),
      ...(event.rating ? { rating: event.rating } : {}),
      strength: 1,
      confidence: 1,
      occurredAt: event.occurredAt,
      sourceEventId: event.eventId,
    })];
  });
}

/**
 * Erasure is the deliberate exception to append-only history. The caller
 * must persist this empty ledger and delete all derived profile/cache copies.
 */
export function purgeRecommendationEventLedger(
  ledger: RecommendationEventLedger,
  erasedAt: string,
): { readonly ledger: RecommendationEventLedger; readonly receipt: RecommendationLedgerPurgeReceipt } {
  assertCanonicalTimestamp(erasedAt, "erasedAt");
  return {
    ledger: createEmptyRecommendationEventLedger(),
    receipt: {
      schemaVersion: 1,
      erasedAt,
      removedEventCount: ledger.events.length,
    },
  };
}
