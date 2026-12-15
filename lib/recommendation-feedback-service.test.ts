import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  createRecommendationFeedbackService,
  validateRecommendationLedgerExport,
} from "./recommendation-feedback-service.ts";
import { openRecommendationLedgerStore } from "./recommendation-event-ledger-store.ts";
import type {
  RecommendationImpressionEvent,
  RecommendationInteractionEvent,
} from "./recommendation-event-ledger.ts";

const itemId = createCanonicalAnimeId("01JFEEDBACKSERVICE01");
const t0 = "2026-12-15T10:00:00.000Z";
const t1 = "2026-12-15T10:01:00.000Z";
const t2 = "2026-12-15T10:02:00.000Z";
const t3 = "2026-12-15T10:03:00.000Z";
let sequence = 0;

function impression(): RecommendationImpressionEvent {
  return {
    schemaVersion: 1, kind: "impression", eventId: "impression-event",
    impressionId: "impression-1", recommendationSetId: "set-1",
    requestId: "request-1", itemId, task: "for_you",
    rank: 1, position: 0, engineVersion: "ranker-v1",
    retrievalSources: ["preference-profile"],
    occurredAt: t1, recordedAt: t1,
  };
}

function like(): RecommendationInteractionEvent {
  return {
    schemaVersion: 1, kind: "interaction", eventId: "like-event",
    action: "like", itemId, impressionId: "impression-1",
    feature: "romance", occurredAt: t2, recordedAt: t2,
  };
}

function name(): string {
  sequence += 1;
  return `anime-nexus-feedback-service-${sequence}`;
}

async function deleteDatabase(factory: IDBFactory, databaseName: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(databaseName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("Unable to delete test database"));
    request.onblocked = () => reject(new Error("Test database deletion was blocked"));
  });
}

describe("recommendation feedback service", () => {
  it("builds preference profiles only while recommendation-learning consent is active", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      assert.equal(await service.buildProfile({ asOf: t3, itemProfiles: [] }), null);
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await service.record(impression());
      await service.record(like());

      const profile = await service.buildProfile({ asOf: t3, itemProfiles: [] });
      assert.ok(profile);
      assert.equal(profile.stableEvidence.length, 2);
      assert.equal(profile.stableEvidence[1].feature, "romance");
      assert.equal(profile.stableEvidence[1].direction, "positive");

      await service.setConsent({
        eventId: "consent-withdrawn", action: "withdrawn",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t3, recordedAt: t3,
      });
      assert.equal(await service.buildProfile({ asOf: t3, itemProfiles: [] }), null);
      assert.deepEqual(await service.preferenceEvidence(), []);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("fails closed when consent is withdrawn during profile construction", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await service.record(impression());
      await service.record(like());

      const originalRead = store.read.bind(store);
      let readCount = 0;
      store.read = async () => {
        readCount += 1;
        if (readCount === 2) {
          await store.append({
            schemaVersion: 1, kind: "consent", eventId: "consent-withdrawn",
            scope: "recommendation-learning", action: "withdrawn",
            policyVersion: "recommendation-learning-v1",
            occurredAt: t3, recordedAt: t3,
          });
        }
        return originalRead();
      };

      const profile = await service.buildProfile({ asOf: t3, itemProfiles: [] });
      assert.equal(profile, null);
      assert.equal(readCount, 2);
      assert.deepEqual(await service.preferenceEvidence(), []);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("rebuilds from the latest ledger revision when new evidence arrives mid-build", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await service.record(impression());
      await service.record(like());

      const originalRead = store.read.bind(store);
      let readCount = 0;
      store.read = async () => {
        readCount += 1;
        if (readCount === 2) {
          await store.append({
            schemaVersion: 1, kind: "interaction", eventId: "save-during-build",
            action: "save", itemId, occurredAt: t3, recordedAt: t3,
          });
        }
        return originalRead();
      };

      const profile = await service.buildProfile({ asOf: t3, itemProfiles: [] });
      assert.ok(profile);
      assert.equal(profile.stableEvidence.length, 3);
      assert.equal(readCount, 4);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("exposes impression-linked outcomes with their verified ledger revision", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await service.record(impression());
      await service.record(like());

      const result = await service.outcomeAttribution();
      assert.equal(result.snapshotRevision, 3);
      assert.equal(result.attribution?.consent, "active");
      assert.equal(result.attribution?.exposureCount, 1);
      assert.equal(result.attribution?.interactionCount, 1);
      assert.equal(result.attribution?.exposures[0]?.signals.explicitPreference, "like");
      assert.equal(result.attribution?.exposures[0]?.timeToFirstInteractionMs, 60_000);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("returns inactive attribution when consent is withdrawn during the read", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await service.record(impression());
      await service.record(like());

      const originalRead = store.read.bind(store);
      let readCount = 0;
      store.read = async () => {
        readCount += 1;
        if (readCount === 2) {
          await store.append({
            schemaVersion: 1, kind: "consent", eventId: "consent-withdrawn",
            scope: "recommendation-learning", action: "withdrawn",
            policyVersion: "recommendation-learning-v1",
            occurredAt: t3, recordedAt: t3,
          });
        }
        return originalRead();
      };

      const result = await service.outcomeAttribution();
      assert.equal(result.snapshotRevision, 4);
      assert.equal(result.attribution?.consent, "inactive");
      assert.equal(result.attribution?.exposureCount, 0);
      assert.equal(result.attribution?.interactionCount, 0);
      assert.equal(readCount, 2);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("caches preference evidence by ledger revision and clears it after new events", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await service.record(impression());
      await service.record(like());

      const first = await service.preferenceEvidence();
      assert.equal(first.length, 2);
      assert.deepEqual(
        await store.readDerivedProfile("preference-evidence:v1"),
        first,
      );

      const save: RecommendationInteractionEvent = {
        schemaVersion: 1, kind: "interaction", eventId: "save-event",
        action: "save", itemId, occurredAt: t3, recordedAt: t3,
      };
      await service.record(save);
      assert.equal(await store.readDerivedProfile("preference-evidence:v1"), null);

      const refreshed = await service.preferenceEvidence();
      assert.equal(refreshed.length, 3);
      assert.deepEqual(
        await store.readDerivedProfile("preference-evidence:v1"),
        refreshed,
      );
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("exports and atomically imports validated ledger history", async () => {
    const factory = new IDBFactory();
    const sourceName = name();
    const targetName = name();
    const sourceStore = await openRecommendationLedgerStore(factory, { databaseName: sourceName });
    const targetStore = await openRecommendationLedgerStore(factory, { databaseName: targetName });
    const source = createRecommendationFeedbackService(sourceStore);
    const target = createRecommendationFeedbackService(targetStore);
    try {
      await source.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await source.record(impression());
      await source.record(like());
      const exported = await source.exportLedger(t3);
      assert.equal(exported.sourceRevision, 3);
      assert.equal(validateRecommendationLedgerExport(exported).ledger.events.length, 3);

      const imported = await target.importLedger(exported, 0);
      assert.equal(imported.revision, 1);
      assert.deepEqual(imported.ledger, exported.ledger);
      await assert.rejects(target.importLedger(exported, 0), /revision conflict/i);
    } finally {
      sourceStore.close();
      targetStore.close();
      await deleteDatabase(factory, sourceName);
      await deleteDatabase(factory, targetName);
    }
  });

  it("rejects malformed exports before replacing existing data", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await assert.rejects(
        service.importLedger({ schemaVersion: 99 }, 1),
        /unsupported recommendation ledger export schema/i,
      );
      assert.equal((await service.snapshot()).eventCount, 1);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("rejects duplicate event IDs and invalid event sequences in exports", () => {
    const event = impression();
    const consentEvent = {
      schemaVersion: 1 as const, kind: "consent" as const,
      eventId: "consent-granted", scope: "recommendation-learning" as const,
      action: "granted" as const, policyVersion: "recommendation-learning-v1",
      occurredAt: t0, recordedAt: t0,
    };
    const invalid = {
      schemaVersion: 1,
      exportedAt: t3,
      sourceRevision: 3,
      ledger: { schemaVersion: 1, events: [consentEvent, event, event] },
    };
    assert.throws(() => validateRecommendationLedgerExport(invalid), /duplicate recommendation event IDs/i);
  });

  it("builds profile and all preference horizons from one verified evidence revision", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await service.record(impression());
      await service.record(like());

      const snapshot = await service.buildPreferenceSnapshot({
        asOf: t3, itemProfiles: [],
      });
      assert.ok(snapshot);
      assert.equal(snapshot.snapshotRevision, 3);
      assert.equal(snapshot.asOf, t3);
      assert.equal(snapshot.preferences.stableEvidence.length, 2);
      assert.equal(snapshot.preferences.stableEvidence[1]?.sourceEventId, "like-event");
      const stableRomance = snapshot.aggregates.stable.features.find(item => item.feature === "romance");
      assert.ok(stableRomance);
      assert.equal(stableRomance.balance, 1);
      assert.deepEqual(stableRomance.sourceEventIds, ["like-event"]);
      assert.equal(snapshot.aggregates.generatedAt, snapshot.preferences.generatedAt);
      assert.equal(snapshot.aggregates.recent.asOf, snapshot.asOf);
      assert.equal(snapshot.aggregates.session.asOf, snapshot.asOf);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("returns no coherent preference snapshot without active consent", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      assert.equal(await service.buildPreferenceSnapshot({
        asOf: t3, itemProfiles: [],
      }), null);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("rejects a coherent snapshot when consent is withdrawn during projection", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await service.record(impression());
      await service.record(like());

      const originalRead = store.read.bind(store);
      let readCount = 0;
      store.read = async () => {
        readCount += 1;
        if (readCount === 2) {
          await store.append({
            schemaVersion: 1, kind: "consent", eventId: "consent-withdrawn",
            scope: "recommendation-learning", action: "withdrawn",
            policyVersion: "recommendation-learning-v1",
            occurredAt: t3, recordedAt: t3,
          });
        }
        return originalRead();
      };

      const snapshot = await service.buildPreferenceSnapshot({
        asOf: t3, itemProfiles: [],
      });
      assert.equal(snapshot, null);
      assert.equal(readCount, 2);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("retries a coherent snapshot after concurrent evidence is appended", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      await store.appendMany([impression(), like()]);

      const originalRead = store.read.bind(store);
      let readCount = 0;
      store.read = async () => {
        readCount += 1;
        if (readCount === 2) {
          await store.append({
            schemaVersion: 1, kind: "interaction", eventId: "save-during-preference-snapshot",
            action: "save", itemId, occurredAt: t3, recordedAt: t3,
          });
        }
        return originalRead();
      };

      const snapshot = await service.buildPreferenceSnapshot({
        asOf: t3, itemProfiles: [],
      });
      assert.ok(snapshot);
      assert.equal(snapshot.snapshotRevision, 3);
      assert.equal(snapshot.preferences.stableEvidence.length, 3);
      assert.equal(snapshot.aggregates.stable.includedEvidenceCount, 1);
      assert.equal(readCount, 4);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

  it("abstains when ledger writes prevent a stable preference snapshot", async () => {
    const factory = new IDBFactory();
    const databaseName = name();
    const store = await openRecommendationLedgerStore(factory, { databaseName });
    const service = createRecommendationFeedbackService(store);
    try {
      await service.setConsent({
        eventId: "consent-granted", action: "granted",
        policyVersion: "recommendation-learning-v1",
        occurredAt: t0, recordedAt: t0,
      });
      const originalRead = store.read.bind(store);
      let readCount = 0;
      let writeCount = 0;
      store.read = async () => {
        readCount += 1;
        if (readCount % 2 === 0) {
          writeCount += 1;
          await store.append({
            schemaVersion: 1, kind: "interaction", eventId: `continuous-write-${writeCount}`,
            action: "save", itemId, occurredAt: t3, recordedAt: t3,
          });
        }
        return originalRead();
      };

      const snapshot = await service.buildPreferenceSnapshot({
        asOf: t3, itemProfiles: [],
      });
      assert.equal(snapshot, null);
      assert.equal(readCount, 6);
      assert.equal(writeCount, 3);
    } finally {
      store.close();
      await deleteDatabase(factory, databaseName);
    }
  });

});
