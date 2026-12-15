import type {
  ItemProfile,
  PreferenceEvidence,
  UserPreferenceProfile,
} from "./domain/recommendation.ts";
import {
  appendRecommendationLedgerEvent,
  createEmptyRecommendationEventLedger,
  hasRecommendationLearningConsent,
  projectRecommendationLedgerToPreferenceEvidence,
  type RecommendationConsentEvent,
  type RecommendationEventLedger,
  type RecommendationLedgerEvent,
} from "./recommendation-event-ledger.ts";
import {
  type RecommendationLedgerPurgeReceipt,
  type RecommendationLedgerRetentionPolicy,
  type RecommendationLedgerRetentionReceipt,
  type RecommendationLedgerSnapshot,
  type RecommendationLedgerStore,
} from "./recommendation-event-ledger-store.ts";
import {
  buildUserPreferenceProfile,
} from "./user-preference-profile.ts";
import {
  aggregatePreferenceEvidence,
  type AggregatedPreferenceProfile,
  type PreferenceAggregationPolicy,
} from "./recommendation-preferences.ts";
import type { TasteClusterPolicy } from "./preference-clusters.ts";
import {
  buildRecommendationOutcomeAttribution,
  type RecommendationOutcomeAttribution,
} from "./recommendation-outcome-attribution.ts";

const PREFERENCE_EVIDENCE_CACHE_KEY = "preference-evidence:v1";

export interface RecommendationLedgerExport {
  readonly schemaVersion: 1;
  readonly exportedAt: string;
  readonly sourceRevision: number;
  readonly ledger: RecommendationEventLedger;
}

export interface RecommendationConsentInput {
  readonly eventId: string;
  readonly action: "granted" | "withdrawn";
  readonly policyVersion: string;
  readonly occurredAt: string;
  readonly recordedAt: string;
}

export interface ConsentedPreferenceSnapshot {
  readonly snapshotRevision: number;
  readonly asOf: string;
  readonly preferences: UserPreferenceProfile;
  readonly aggregates: AggregatedPreferenceProfile;
}

export interface RecommendationFeedbackService {
  snapshot(): Promise<RecommendationLedgerSnapshot>;
  setConsent(input: RecommendationConsentInput, expectedRevision?: number): Promise<RecommendationLedgerSnapshot>;
  record(event: Exclude<RecommendationLedgerEvent, RecommendationConsentEvent>, expectedRevision?: number): Promise<RecommendationLedgerSnapshot>;
  recordBatch(events: readonly Exclude<RecommendationLedgerEvent, RecommendationConsentEvent>[], expectedRevision?: number): Promise<RecommendationLedgerSnapshot>;
  preferenceEvidence(): Promise<readonly PreferenceEvidence[]>;
  outcomeAttribution(): Promise<{
    readonly snapshotRevision: number;
    readonly attribution: RecommendationOutcomeAttribution | null;
  }>;
  buildProfile(input: {
    readonly asOf: string;
    readonly itemProfiles: readonly ItemProfile[];
    readonly aggregationPolicy?: PreferenceAggregationPolicy;
    readonly clusterPolicy?: TasteClusterPolicy;
  }): Promise<UserPreferenceProfile | null>;
  buildPreferenceSnapshot(input: {
    readonly asOf: string;
    readonly itemProfiles: readonly ItemProfile[];
    readonly aggregationPolicy?: PreferenceAggregationPolicy;
    readonly clusterPolicy?: TasteClusterPolicy;
  }): Promise<ConsentedPreferenceSnapshot | null>;
  exportLedger(exportedAt: string): Promise<RecommendationLedgerExport>;
  importLedger(value: unknown, expectedRevision: number): Promise<RecommendationLedgerSnapshot>;
  applyRetention(policy: RecommendationLedgerRetentionPolicy, expectedRevision?: number): Promise<{
    readonly snapshot: RecommendationLedgerSnapshot;
    readonly receipt: RecommendationLedgerRetentionReceipt;
  }>;
  erase(erasedAt: string, expectedRevision?: number): Promise<{
    readonly snapshot: RecommendationLedgerSnapshot;
    readonly receipt: RecommendationLedgerPurgeReceipt;
  }>;
}

function assertCanonicalTimestamp(value: string, label: string): void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError(`${label} must be a canonical ISO timestamp`);
  }
}

function validateExportEnvelope(value: unknown): RecommendationLedgerExport {
  if (!value || typeof value !== "object") {
    throw new TypeError("Recommendation ledger export must be an object");
  }
  const candidate = value as Partial<RecommendationLedgerExport>;
  if (candidate.schemaVersion !== 1) {
    throw new TypeError("Unsupported recommendation ledger export schema");
  }
  if (!Number.isSafeInteger(candidate.sourceRevision) || (candidate.sourceRevision ?? -1) < 0) {
    throw new RangeError("Export sourceRevision must be a non-negative safe integer");
  }
  assertCanonicalTimestamp(candidate.exportedAt ?? "", "exportedAt");
  const ledger = candidate.ledger;
  if (!ledger || ledger.schemaVersion !== 1 || !Array.isArray(ledger.events)) {
    throw new TypeError("Export does not contain a valid recommendation ledger");
  }
  return {
    schemaVersion: 1,
    exportedAt: candidate.exportedAt!,
    sourceRevision: candidate.sourceRevision!,
    ledger,
  };
}

/**
 * Service boundary between the event store and preference-profile projection.
 * This module does not own browser globals, UI state or remote synchronisation.
 */
export function createRecommendationFeedbackService(
  store: RecommendationLedgerStore,
): RecommendationFeedbackService {
  async function currentPreferenceEvidence(): Promise<readonly PreferenceEvidence[]> {
    const snapshot = await store.read();
    if (!hasRecommendationLearningConsent(snapshot.ledger)) return [];

    const cached = await store.readDerivedProfile<readonly PreferenceEvidence[]>(PREFERENCE_EVIDENCE_CACHE_KEY);
    if (cached) return cached;

    const evidence = projectRecommendationLedgerToPreferenceEvidence(snapshot.ledger);
    const cachedSuccessfully = await store.writeDerivedProfile(
      PREFERENCE_EVIDENCE_CACHE_KEY,
      evidence,
      snapshot.revision,
    );
    if (cachedSuccessfully) return evidence;

    // Another tab changed the ledger between the snapshot and cache write.
    // Return a fresh projection rather than publishing stale evidence.
    const latest = await store.read();
    return projectRecommendationLedgerToPreferenceEvidence(latest.ledger);
  }

  async function buildPreferenceSnapshot(input: {
    readonly asOf: string;
    readonly itemProfiles: readonly ItemProfile[];
    readonly aggregationPolicy?: PreferenceAggregationPolicy;
    readonly clusterPolicy?: TasteClusterPolicy;
  }): Promise<ConsentedPreferenceSnapshot | null> {
    // Both projections share one exact evidence array and ledger revision.
    const maximumSnapshotAttempts = 3;
    for (let attempt = 0; attempt < maximumSnapshotAttempts; attempt += 1) {
      const snapshot = await store.read();
      if (!hasRecommendationLearningConsent(snapshot.ledger)) return null;

      const evidence = projectRecommendationLedgerToPreferenceEvidence(snapshot.ledger);
      const preferences = buildUserPreferenceProfile({
        evidence,
        itemProfiles: input.itemProfiles,
        asOf: input.asOf,
        aggregationPolicy: input.aggregationPolicy,
        clusterPolicy: input.clusterPolicy,
      });
      const aggregates = aggregatePreferenceEvidence({
        evidence,
        asOf: input.asOf,
        policy: input.aggregationPolicy,
      });

      const verified = await store.read();
      if (verified.revision === snapshot.revision) {
        return {
          snapshotRevision: snapshot.revision,
          asOf: new Date(Date.parse(input.asOf)).toISOString(),
          preferences,
          aggregates,
        };
      }
      if (!hasRecommendationLearningConsent(verified.ledger)) return null;
    }

    // Sustained cross-tab mutation makes the projection unverifiable.
    return null;
  }

  return {
    snapshot: () => store.read(),

    setConsent(input, expectedRevision) {
      const event: RecommendationConsentEvent = {
        schemaVersion: 1,
        kind: "consent",
        scope: "recommendation-learning",
        eventId: input.eventId,
        action: input.action,
        policyVersion: input.policyVersion,
        occurredAt: input.occurredAt,
        recordedAt: input.recordedAt,
      };
      return store.append(event, expectedRevision);
    },

    record(event, expectedRevision) {
      return store.append(event, expectedRevision);
    },

    recordBatch(events, expectedRevision) {
      if (!Array.isArray(events) || events.length === 0) {
        throw new TypeError("recordBatch requires at least one recommendation event");
      }
      if (events.some(event => event.kind === "consent")) {
        throw new TypeError("Consent events must be recorded through setConsent");
      }
      return store.appendMany(events, expectedRevision);
    },

    preferenceEvidence: currentPreferenceEvidence,

    async outcomeAttribution() {
      const maximumSnapshotAttempts = 3;
      for (let attempt = 0; attempt < maximumSnapshotAttempts; attempt += 1) {
        const snapshot = await store.read();
        const attribution = buildRecommendationOutcomeAttribution(snapshot.ledger);
        const verified = await store.read();
        if (verified.revision === snapshot.revision) {
          return { snapshotRevision: snapshot.revision, attribution };
        }
        if (!hasRecommendationLearningConsent(verified.ledger)) {
          return {
            snapshotRevision: verified.revision,
            attribution: buildRecommendationOutcomeAttribution(verified.ledger),
          };
        }
      }
      return { snapshotRevision: (await store.read()).revision, attribution: null };
    },

    async buildProfile(input) {
      const snapshot = await buildPreferenceSnapshot(input);
      return snapshot?.preferences ?? null;
    },

    buildPreferenceSnapshot,



    async exportLedger(exportedAt) {
      assertCanonicalTimestamp(exportedAt, "exportedAt");
      const snapshot = await store.read();
      return {
        schemaVersion: 1,
        exportedAt,
        sourceRevision: snapshot.revision,
        ledger: snapshot.ledger,
      };
    },

    async importLedger(value, expectedRevision) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw new RangeError("expectedRevision must be a non-negative safe integer");
      }
      const validated = validateExportEnvelope(value);
      // The store replays every event through the pure ledger validator before
      // opening the write transaction, then replaces history atomically.
      return store.replace(validated.ledger, expectedRevision);
    },

    applyRetention(policy, expectedRevision) {
      return store.prune(policy, expectedRevision);
    },

    erase(erasedAt, expectedRevision) {
      return store.purge(erasedAt, expectedRevision);
    },
  };
}

/** Validate a ledger export without mutating a store. */
export function validateRecommendationLedgerExport(value: unknown): RecommendationLedgerExport {
  const validated = validateExportEnvelope(value);
  let ledger = createEmptyRecommendationEventLedger();
  for (const event of validated.ledger.events) {
    const next = appendRecommendationLedgerEvent(ledger, event);
    if (next === ledger) {
      throw new TypeError("Export contains duplicate recommendation event IDs");
    }
    ledger = next;
  }
  return { ...validated, ledger };
}
