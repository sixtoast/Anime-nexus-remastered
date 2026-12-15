import {
  appendRecommendationLedgerEvent,
  createEmptyRecommendationEventLedger,
  type RecommendationEventLedger,
  type RecommendationLedgerEvent,
} from "./recommendation-event-ledger.ts";

const DATABASE_VERSION = 1;
const EVENTS_STORE = "events";
const META_STORE = "meta";
const DERIVED_STORE = "derivedProfiles";
const META_KEY = "ledger";

interface LedgerEventRecord {
  readonly sequence?: number;
  readonly eventId: string;
  readonly event: RecommendationLedgerEvent;
}

interface LedgerMetadataRecord {
  readonly key: typeof META_KEY;
  readonly schemaVersion: 1;
  readonly revision: number;
  readonly eventCount: number;
  readonly lastUpdatedAt: string | null;
}

interface DerivedProfileRecord<T = unknown> {
  readonly key: string;
  readonly sourceRevision: number;
  readonly value: T;
}

export interface RecommendationLedgerSnapshot {
  readonly ledger: RecommendationEventLedger;
  readonly revision: number;
  readonly eventCount: number;
  readonly lastUpdatedAt: string | null;
}

export interface RecommendationLedgerRetentionPolicy {
  /** Canonical ISO timestamp. Events older than this are eligible for removal. */
  readonly olderThan: string;
  /** Maximum retained event count, including the latest consent event. */
  readonly maxEvents: number;
  /** Canonical timestamp used for the retention metadata update. */
  readonly prunedAt: string;
}

export interface RecommendationLedgerRetentionReceipt {
  readonly removedEventCount: number;
  readonly retainedEventCount: number;
  readonly removedDerivedProfileCount: number;
  readonly olderThan: string;
  readonly prunedAt: string;
}

export interface RecommendationLedgerPurgeReceipt {
  readonly erasedAt: string;
  readonly removedEventCount: number;
  readonly removedDerivedProfileCount: number;
}

export interface RecommendationLedgerStore {
  read(): Promise<RecommendationLedgerSnapshot>;
  append(
    event: RecommendationLedgerEvent,
    expectedRevision?: number,
  ): Promise<RecommendationLedgerSnapshot>;
  /** Atomically append a related event batch and advance the revision once. */
  appendMany(events: readonly RecommendationLedgerEvent[], expectedRevision?: number): Promise<RecommendationLedgerSnapshot>;
  replace(
    ledger: RecommendationEventLedger,
    expectedRevision?: number,
  ): Promise<RecommendationLedgerSnapshot>;
  prune(
    policy: RecommendationLedgerRetentionPolicy,
    expectedRevision?: number,
  ): Promise<{ readonly snapshot: RecommendationLedgerSnapshot; readonly receipt: RecommendationLedgerRetentionReceipt }>;
  readDerivedProfile<T>(key: string): Promise<T | null>;
  writeDerivedProfile<T>(key: string, value: T, sourceRevision: number): Promise<boolean>;
  purge(
    erasedAt: string,
    expectedRevision?: number,
  ): Promise<{ readonly snapshot: RecommendationLedgerSnapshot; readonly receipt: RecommendationLedgerPurgeReceipt }>;
  close(): void;
}

export class RecommendationLedgerRevisionConflictError extends Error {
  readonly expectedRevision: number;
  readonly actualRevision: number;

  constructor(expectedRevision: number, actualRevision: number) {
    super(`Recommendation ledger revision conflict: expected ${expectedRevision}, found ${actualRevision}`);
    this.name = "RecommendationLedgerRevisionConflictError";
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

function assertCanonicalTimestamp(value: string, label: string): void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError(`${label} must be a canonical ISO timestamp`);
  }
}

function assertRevision(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`);
  }
}

function assertKey(value: string): void {
  if (typeof value !== "string" || !value.trim() || value.length > 128) {
    throw new TypeError("Derived profile key must be a non-empty string of at most 128 characters");
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionCompletion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function abortQuietly(transaction: IDBTransaction): void {
  try {
    transaction.abort();
  } catch {
    // The transaction may already have completed or aborted.
  }
}

function toSnapshot(
  records: readonly LedgerEventRecord[],
  metadata: LedgerMetadataRecord,
): RecommendationLedgerSnapshot {
  return {
    ledger: {
      schemaVersion: 1,
      events: records.map(record => record.event),
    },
    revision: metadata.revision,
    eventCount: metadata.eventCount,
    lastUpdatedAt: metadata.lastUpdatedAt,
  };
}

function latestConsentEvent(
  events: readonly RecommendationLedgerEvent[],
): RecommendationLedgerEvent | null {
  return events
    .filter(event => event.kind === "consent")
    .sort((left, right) =>
      Date.parse(right.recordedAt) - Date.parse(left.recordedAt) ||
      right.eventId.localeCompare(left.eventId),
    )[0] ?? null;
}

function applyRetentionPolicy(
  records: readonly LedgerEventRecord[],
  policy: RecommendationLedgerRetentionPolicy,
): LedgerEventRecord[] {
  assertCanonicalTimestamp(policy.olderThan, "olderThan");
  assertCanonicalTimestamp(policy.prunedAt, "prunedAt");
  if (!Number.isSafeInteger(policy.maxEvents) || policy.maxEvents < 1) {
    throw new RangeError("maxEvents must be a positive safe integer");
  }

  const events = records.map(record => record.event);
  const latestConsent = latestConsentEvent(events);
  let selected = records.filter(record =>
    Date.parse(record.event.occurredAt) >= Date.parse(policy.olderThan) ||
    record.event.eventId === latestConsent?.eventId,
  );

  if (selected.length > policy.maxEvents) {
    selected = selected.slice(-policy.maxEvents);
  }
  if (latestConsent && !selected.some(record => record.event.eventId === latestConsent.eventId)) {
    const latestConsentRecord = records.find(record => record.event.eventId === latestConsent.eventId);
    const nonConsentSlots = policy.maxEvents - 1;
    const recentNonConsent = nonConsentSlots > 0 ? selected.slice(-nonConsentSlots) : [];
    selected = latestConsentRecord ? [...recentNonConsent, latestConsentRecord] : recentNonConsent;
    selected.sort((left, right) => (left.sequence ?? 0) - (right.sequence ?? 0));
  }

  const retainedImpressionIds = new Set(
    selected.flatMap(record => record.event.kind === "impression" ? [record.event.impressionId] : []),
  );
  selected = selected.filter(record => {
    const event = record.event;
    return !(event.kind === "interaction" && event.impressionId &&
      !retainedImpressionIds.has(event.impressionId));
  });

  const retainedIds = new Set(selected.map(record => record.event.eventId));
  selected = selected.filter(record =>
    record.event.kind !== "retraction" || retainedIds.has(record.event.targetEventId),
  );

  return selected;
}

function validateImportedLedger(input: RecommendationEventLedger): RecommendationEventLedger {
  if (!input || input.schemaVersion !== 1 || !Array.isArray(input.events)) {
    throw new TypeError("Imported recommendation ledger has an unsupported schema");
  }
  let validated = createEmptyRecommendationEventLedger();
  for (const event of input.events) {
    const next = appendRecommendationLedgerEvent(validated, event);
    if (next === validated) {
      throw new TypeError("Imported recommendation ledger contains duplicate event IDs");
    }
    validated = next;
  }
  return validated;
}

class IndexedDbRecommendationLedgerStore implements RecommendationLedgerStore {
  private readonly database: IDBDatabase;

  constructor(database: IDBDatabase) {
    this.database = database;
  }

  async read(): Promise<RecommendationLedgerSnapshot> {
    const transaction = this.database.transaction([EVENTS_STORE, META_STORE], "readonly");
    const done = transactionCompletion(transaction);
    try {
      const [records, metadata] = await Promise.all([
        requestResult(transaction.objectStore(EVENTS_STORE).getAll() as IDBRequest<LedgerEventRecord[]>),
        requestResult(transaction.objectStore(META_STORE).get(META_KEY) as IDBRequest<LedgerMetadataRecord>),
      ]);
      await done;
      if (!metadata) throw new Error("Recommendation ledger metadata is missing");
      return toSnapshot(records, metadata);
    } catch (error) {
      abortQuietly(transaction);
      await done.catch(() => undefined);
      throw error;
    }
  }

  async append(
    event: RecommendationLedgerEvent,
    expectedRevision?: number,
  ): Promise<RecommendationLedgerSnapshot> {
    if (expectedRevision !== undefined) assertRevision(expectedRevision, "expectedRevision");
    const transaction = this.database.transaction([EVENTS_STORE, META_STORE, DERIVED_STORE], "readwrite");
    const done = transactionCompletion(transaction);
    try {
      const eventStore = transaction.objectStore(EVENTS_STORE);
      const metadataStore = transaction.objectStore(META_STORE);
      const derivedStore = transaction.objectStore(DERIVED_STORE);
      const [records, metadata] = await Promise.all([
        requestResult(eventStore.getAll() as IDBRequest<LedgerEventRecord[]>),
        requestResult(metadataStore.get(META_KEY) as IDBRequest<LedgerMetadataRecord>),
      ]);
      if (!metadata) throw new Error("Recommendation ledger metadata is missing");

      const current = toSnapshot(records, metadata);
      const nextLedger = appendRecommendationLedgerEvent(current.ledger, event);
      if (nextLedger === current.ledger) {
        await done;
        return current;
      }
      if (expectedRevision !== undefined && expectedRevision !== metadata.revision) {
        throw new RecommendationLedgerRevisionConflictError(expectedRevision, metadata.revision);
      }

      const appendedEvent = nextLedger.events[nextLedger.events.length - 1];
      await Promise.all([
        requestResult(eventStore.add({ eventId: appendedEvent.eventId, event: appendedEvent })),
        requestResult(metadataStore.put({
          ...metadata,
          revision: metadata.revision + 1,
          eventCount: metadata.eventCount + 1,
          lastUpdatedAt: appendedEvent.recordedAt,
        } satisfies LedgerMetadataRecord)),
        requestResult(derivedStore.clear()),
      ]);
      await done;
      return {
        ledger: nextLedger,
        revision: metadata.revision + 1,
        eventCount: metadata.eventCount + 1,
        lastUpdatedAt: appendedEvent.recordedAt,
      };
    } catch (error) {
      abortQuietly(transaction);
      await done.catch(() => undefined);
      throw error;
    }
  }

  async appendMany(
    events: readonly RecommendationLedgerEvent[],
    expectedRevision?: number,
  ): Promise<RecommendationLedgerSnapshot> {
    if (expectedRevision !== undefined) assertRevision(expectedRevision, "expectedRevision");
    if (!Array.isArray(events)) throw new TypeError("Ledger event batch must be an array");
    if (events.length === 0) return this.read();

    const transaction = this.database.transaction([EVENTS_STORE, META_STORE, DERIVED_STORE], "readwrite");
    const done = transactionCompletion(transaction);
    try {
      const eventStore = transaction.objectStore(EVENTS_STORE);
      const metadataStore = transaction.objectStore(META_STORE);
      const derivedStore = transaction.objectStore(DERIVED_STORE);
      const [records, metadata] = await Promise.all([
        requestResult(eventStore.getAll() as IDBRequest<LedgerEventRecord[]>),
        requestResult(metadataStore.get(META_KEY) as IDBRequest<LedgerMetadataRecord>),
      ]);
      if (!metadata) throw new Error("Recommendation ledger metadata is missing");

      const current = toSnapshot(records, metadata);
      let nextLedger = current.ledger;
      for (const event of events) nextLedger = appendRecommendationLedgerEvent(nextLedger, event);
      if (nextLedger === current.ledger) {
        await done;
        return current;
      }
      if (expectedRevision !== undefined && expectedRevision !== metadata.revision) {
        throw new RecommendationLedgerRevisionConflictError(expectedRevision, metadata.revision);
      }

      const appendedEvents = nextLedger.events.slice(current.ledger.events.length);
      for (const event of appendedEvents) {
        await requestResult(eventStore.add({ eventId: event.eventId, event }));
      }
      const lastUpdatedAt = appendedEvents[appendedEvents.length - 1]!.recordedAt;
      await Promise.all([
        requestResult(metadataStore.put({
          ...metadata,
          revision: metadata.revision + 1,
          eventCount: metadata.eventCount + appendedEvents.length,
          lastUpdatedAt,
        } satisfies LedgerMetadataRecord)),
        requestResult(derivedStore.clear()),
      ]);
      await done;
      return {
        ledger: nextLedger,
        revision: metadata.revision + 1,
        eventCount: metadata.eventCount + appendedEvents.length,
        lastUpdatedAt,
      };
    } catch (error) {
      abortQuietly(transaction);
      await done.catch(() => undefined);
      throw error;
    }
  }

  async replace(
    input: RecommendationEventLedger,
    expectedRevision?: number,
  ): Promise<RecommendationLedgerSnapshot> {
    if (expectedRevision !== undefined) assertRevision(expectedRevision, "expectedRevision");
    const validated = validateImportedLedger(input);
    const transaction = this.database.transaction([EVENTS_STORE, META_STORE, DERIVED_STORE], "readwrite");
    const done = transactionCompletion(transaction);
    try {
      const eventStore = transaction.objectStore(EVENTS_STORE);
      const metadataStore = transaction.objectStore(META_STORE);
      const derivedStore = transaction.objectStore(DERIVED_STORE);
      const metadata = await requestResult(
        metadataStore.get(META_KEY) as IDBRequest<LedgerMetadataRecord>,
      );
      if (!metadata) throw new Error("Recommendation ledger metadata is missing");
      if (expectedRevision !== undefined && expectedRevision !== metadata.revision) {
        throw new RecommendationLedgerRevisionConflictError(expectedRevision, metadata.revision);
      }

      await requestResult(eventStore.clear());
      for (const event of validated.events) {
        await requestResult(eventStore.add({ eventId: event.eventId, event }));
      }
      const lastUpdatedAt = validated.events[validated.events.length - 1]?.recordedAt ?? null;
      await Promise.all([
        requestResult(metadataStore.put({
          ...metadata,
          revision: metadata.revision + 1,
          eventCount: validated.events.length,
          lastUpdatedAt,
        } satisfies LedgerMetadataRecord)),
        requestResult(derivedStore.clear()),
      ]);
      await done;
      return {
        ledger: validated,
        revision: metadata.revision + 1,
        eventCount: validated.events.length,
        lastUpdatedAt,
      };
    } catch (error) {
      abortQuietly(transaction);
      await done.catch(() => undefined);
      throw error;
    }
  }

  async prune(
    policy: RecommendationLedgerRetentionPolicy,
    expectedRevision?: number,
  ): Promise<{ readonly snapshot: RecommendationLedgerSnapshot; readonly receipt: RecommendationLedgerRetentionReceipt }> {
    if (expectedRevision !== undefined) assertRevision(expectedRevision, "expectedRevision");
    const transaction = this.database.transaction([EVENTS_STORE, META_STORE, DERIVED_STORE], "readwrite");
    const done = transactionCompletion(transaction);
    try {
      const eventStore = transaction.objectStore(EVENTS_STORE);
      const metadataStore = transaction.objectStore(META_STORE);
      const derivedStore = transaction.objectStore(DERIVED_STORE);
      const [records, metadata, derivedRecords] = await Promise.all([
        requestResult(eventStore.getAll() as IDBRequest<LedgerEventRecord[]>),
        requestResult(metadataStore.get(META_KEY) as IDBRequest<LedgerMetadataRecord>),
        requestResult(derivedStore.getAll() as IDBRequest<DerivedProfileRecord[]>),
      ]);
      if (!metadata) throw new Error("Recommendation ledger metadata is missing");
      if (expectedRevision !== undefined && expectedRevision !== metadata.revision) {
        throw new RecommendationLedgerRevisionConflictError(expectedRevision, metadata.revision);
      }

      const retained = applyRetentionPolicy(records, policy);
      const removedEventCount = records.length - retained.length;
      if (removedEventCount > 0) {
        await requestResult(eventStore.clear());
        for (const record of retained) {
          await requestResult(eventStore.add({ eventId: record.eventId, event: record.event }));
        }
        await Promise.all([
          requestResult(metadataStore.put({
            ...metadata,
            revision: metadata.revision + 1,
            eventCount: retained.length,
            lastUpdatedAt: policy.prunedAt,
          } satisfies LedgerMetadataRecord)),
          requestResult(derivedStore.clear()),
        ]);
      }
      await done;

      const nextRevision = metadata.revision + (removedEventCount > 0 ? 1 : 0);
      const snapshot: RecommendationLedgerSnapshot = {
        ledger: { schemaVersion: 1, events: retained.map(record => record.event) },
        revision: nextRevision,
        eventCount: retained.length,
        lastUpdatedAt: removedEventCount > 0 ? policy.prunedAt : metadata.lastUpdatedAt,
      };
      return {
        snapshot,
        receipt: {
          removedEventCount,
          retainedEventCount: retained.length,
          removedDerivedProfileCount: removedEventCount > 0 ? derivedRecords.length : 0,
          olderThan: policy.olderThan,
          prunedAt: policy.prunedAt,
        },
      };
    } catch (error) {
      abortQuietly(transaction);
      await done.catch(() => undefined);
      throw error;
    }
  }

  async readDerivedProfile<T>(key: string): Promise<T | null> {
    assertKey(key);
    const transaction = this.database.transaction([DERIVED_STORE, META_STORE], "readonly");
    const done = transactionCompletion(transaction);
    try {
      const [record, metadata] = await Promise.all([
        requestResult(transaction.objectStore(DERIVED_STORE).get(key) as IDBRequest<DerivedProfileRecord<T> | undefined>),
        requestResult(transaction.objectStore(META_STORE).get(META_KEY) as IDBRequest<LedgerMetadataRecord>),
      ]);
      await done;
      if (!record || !metadata || record.sourceRevision !== metadata.revision) return null;
      return record.value;
    } catch (error) {
      abortQuietly(transaction);
      await done.catch(() => undefined);
      throw error;
    }
  }

  async writeDerivedProfile<T>(key: string, value: T, sourceRevision: number): Promise<boolean> {
    assertKey(key);
    assertRevision(sourceRevision, "sourceRevision");
    const transaction = this.database.transaction([DERIVED_STORE, META_STORE], "readwrite");
    const done = transactionCompletion(transaction);
    try {
      const metadata = await requestResult(
        transaction.objectStore(META_STORE).get(META_KEY) as IDBRequest<LedgerMetadataRecord>,
      );
      if (!metadata) throw new Error("Recommendation ledger metadata is missing");
      if (metadata.revision !== sourceRevision) {
        await done;
        return false;
      }
      await requestResult(transaction.objectStore(DERIVED_STORE).put({ key, value, sourceRevision } satisfies DerivedProfileRecord<T>));
      await done;
      return true;
    } catch (error) {
      abortQuietly(transaction);
      await done.catch(() => undefined);
      throw error;
    }
  }

  async purge(
    erasedAt: string,
    expectedRevision?: number,
  ): Promise<{ readonly snapshot: RecommendationLedgerSnapshot; readonly receipt: RecommendationLedgerPurgeReceipt }> {
    assertCanonicalTimestamp(erasedAt, "erasedAt");
    if (expectedRevision !== undefined) assertRevision(expectedRevision, "expectedRevision");
    const transaction = this.database.transaction([EVENTS_STORE, META_STORE, DERIVED_STORE], "readwrite");
    const done = transactionCompletion(transaction);
    try {
      const eventStore = transaction.objectStore(EVENTS_STORE);
      const derivedStore = transaction.objectStore(DERIVED_STORE);
      const metadataStore = transaction.objectStore(META_STORE);
      const [records, derivedRecords, metadata] = await Promise.all([
        requestResult(eventStore.getAll() as IDBRequest<LedgerEventRecord[]>),
        requestResult(derivedStore.getAll() as IDBRequest<DerivedProfileRecord[]>),
        requestResult(metadataStore.get(META_KEY) as IDBRequest<LedgerMetadataRecord>),
      ]);
      if (!metadata) throw new Error("Recommendation ledger metadata is missing");
      if (expectedRevision !== undefined && expectedRevision !== metadata.revision) {
        throw new RecommendationLedgerRevisionConflictError(expectedRevision, metadata.revision);
      }

      await Promise.all([
        requestResult(eventStore.clear()),
        requestResult(derivedStore.clear()),
        requestResult(metadataStore.put({
          ...metadata,
          revision: metadata.revision + 1,
          eventCount: 0,
          lastUpdatedAt: erasedAt,
        } satisfies LedgerMetadataRecord)),
      ]);
      await done;

      return {
        snapshot: {
          ledger: createEmptyRecommendationEventLedger(),
          revision: metadata.revision + 1,
          eventCount: 0,
          lastUpdatedAt: erasedAt,
        },
        receipt: {
          erasedAt,
          removedEventCount: records.length,
          removedDerivedProfileCount: derivedRecords.length,
        },
      };
    } catch (error) {
      abortQuietly(transaction);
      await done.catch(() => undefined);
      throw error;
    }
  }

  close(): void {
    this.database.close();
  }
}

/**
 * Opens a same-origin, browser-local ledger database. Pass the browser's
 * IndexedDB factory explicitly so importing this module is safe during SSR.
 */
export function openRecommendationLedgerStore(
  factory: IDBFactory,
  options: { readonly databaseName?: string } = {},
): Promise<RecommendationLedgerStore> {
  const databaseName = options.databaseName ?? "anime-nexus-recommendation-ledger";
  if (!databaseName.trim() || databaseName.length > 128) {
    return Promise.reject(new TypeError("databaseName must be a non-empty string of at most 128 characters"));
  }

  return new Promise((resolve, reject) => {
    const request = factory.open(databaseName, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(EVENTS_STORE)) {
        const events = database.createObjectStore(EVENTS_STORE, {
          keyPath: "sequence",
          autoIncrement: true,
        });
        events.createIndex("eventId", "eventId", { unique: true });
      }
      if (!database.objectStoreNames.contains(META_STORE)) {
        database.createObjectStore(META_STORE, { keyPath: "key" });
      }
      if (!database.objectStoreNames.contains(DERIVED_STORE)) {
        database.createObjectStore(DERIVED_STORE, { keyPath: "key" });
      }
      request.transaction?.objectStore(META_STORE).put({
        key: META_KEY,
        schemaVersion: 1,
        revision: 0,
        eventCount: 0,
        lastUpdatedAt: null,
      } satisfies LedgerMetadataRecord);
    };
    request.onerror = () => reject(request.error ?? new Error("Unable to open recommendation ledger database"));
    request.onblocked = () => reject(new Error("Recommendation ledger database upgrade is blocked by another open tab"));
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(new IndexedDbRecommendationLedgerStore(database));
    };
  });
}
