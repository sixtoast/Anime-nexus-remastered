import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  openRecommendationLedgerStore,
  RecommendationLedgerRevisionConflictError,
} from "./recommendation-event-ledger-store.ts";
import type {
  RecommendationConsentEvent,
  RecommendationImpressionEvent,
  RecommendationInteractionEvent,
  RecommendationEventRetraction,
} from "./recommendation-event-ledger.ts";

const itemId = createCanonicalAnimeId("01JLEDGERSTORE01");
const t0 = "2026-12-15T10:00:00.000Z";
const t1 = "2026-12-15T10:01:00.000Z";
const t2 = "2026-12-15T10:02:00.000Z";
const t3 = "2026-12-15T10:03:00.000Z";
const t4 = "2026-12-15T10:04:00.000Z";
let databaseSequence = 0;

function consent(): RecommendationConsentEvent {
  return {
    schemaVersion: 1, kind: "consent", eventId: "consent-granted",
    scope: "recommendation-learning", action: "granted",
    policyVersion: "recommendation-learning-v1",
    occurredAt: t0, recordedAt: t0,
  };
}

function impression(
  eventId: string,
  impressionId: string,
  setId: string,
  position: number,
  rank: number,
  occurredAt: string,
): RecommendationImpressionEvent {
  return {
    schemaVersion: 1, kind: "impression", eventId, impressionId,
    recommendationSetId: setId, requestId: `request-${setId}`,
    itemId, task: "for_you", rank, position, engineVersion: "ranker-v1",
    retrievalSources: ["preference-profile"],
    occurredAt, recordedAt: occurredAt,
  };
}

function interaction(
  eventId: string,
  impressionId: string,
  occurredAt: string,
): RecommendationInteractionEvent {
  return {
    schemaVersion: 1, kind: "interaction", eventId,
    action: "like", itemId, impressionId,
    occurredAt, recordedAt: occurredAt,
  };
}

function retraction(eventId: string, targetEventId: string, occurredAt: string): RecommendationEventRetraction {
  return {
    schemaVersion: 1, kind: "retraction", eventId, targetEventId,
    reason: "user-correction", occurredAt, recordedAt: occurredAt,
  };
}

function databaseName(): string {
  databaseSequence += 1;
  return `anime-nexus-ledger-test-${databaseSequence}`;
}

async function deleteDatabase(factory: IDBFactory, name: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("Unable to delete test database"));
    request.onblocked = () => reject(new Error("Test database deletion was blocked"));
  });
}

async function withStores<T>(
  callback: (name: string, first: Awaited<ReturnType<typeof openRecommendationLedgerStore>>,
    second: Awaited<ReturnType<typeof openRecommendationLedgerStore>>) => Promise<T>,
): Promise<T> {
  const name = databaseName();
  const factory = new IDBFactory();
  const first = await openRecommendationLedgerStore(factory, { databaseName: name });
  const second = await openRecommendationLedgerStore(factory, { databaseName: name });
  try {
    return await callback(name, first, second);
  } finally {
    first.close();
    second.close();
    await deleteDatabase(factory, name);
  }
}

describe("IndexedDB recommendation ledger store", () => {
  it("persists ledger events and revisions across independent store instances", async () => {
    await withStores(async (_name, first, second) => {
      const initial = await first.read();
      assert.equal(initial.revision, 0);
      const saved = await first.append(consent(), initial.revision);
      const reloaded = await second.read();
      assert.equal(reloaded.revision, 1);
      assert.equal(reloaded.eventCount, 1);
      assert.equal(reloaded.ledger.events[0].eventId, "consent-granted");
      assert.equal(saved.lastUpdatedAt, t0);
    });
  });

  it("serialises concurrent writes and rejects stale optimistic revisions", async () => {
    await withStores(async (_name, first, second) => {
      await first.append(consent());
      const base = await first.read();
      const writes = await Promise.allSettled([
        first.append(impression("impression-event-a", "impression-a", "set-a", 0, 1, t1), base.revision),
        second.append(impression("impression-event-b", "impression-b", "set-b", 0, 1, t1), base.revision),
      ]);
      assert.equal(writes.filter(result => result.status === "fulfilled").length, 1);
      const rejected = writes.find(result => result.status === "rejected");
      assert.equal(rejected?.status === "rejected" &&
        rejected.reason instanceof RecommendationLedgerRevisionConflictError, true);
      const current = await first.read();
      assert.equal(current.revision, 2);
      assert.equal(current.eventCount, 2);
    });
  });

  it("treats a repeated event ID and identical payload as an idempotent no-op", async () => {
    await withStores(async (_name, first) => {
      await first.append(consent());
      const event = impression("impression-event", "impression", "set", 0, 1, t1);
      const once = await first.append(event);
      const twice = await first.append(event, 0);
      assert.equal(twice.revision, once.revision);
      assert.equal(twice.eventCount, once.eventCount);
    });
  });

  it("appends a recommendation set as one atomic revision", async () => {
    await withStores(async (_name, first) => {
      await first.append(consent());
      const saved = await first.appendMany([
        impression("batch-event-a", "batch-impression-a", "batch-set", 0, 1, t1),
        impression("batch-event-b", "batch-impression-b", "batch-set", 1, 2, t1),
      ], 1);
      assert.equal(saved.revision, 2);
      assert.equal(saved.eventCount, 3);
      assert.deepEqual(saved.ledger.events.slice(1).map(event =>
        event.kind === "impression" ? event.position : -1), [0, 1]);
    });
  });

  it("rolls back the complete batch when one event violates set integrity", async () => {
    await withStores(async (_name, first) => {
      await first.append(consent());
      await assert.rejects(first.appendMany([
        impression("batch-event-a", "batch-impression-a", "batch-set", 0, 1, t1),
        impression("batch-event-b", "batch-impression-b", "batch-set", 0, 2, t1),
      ], 1), /positions and pre-optimisation ranks must be unique/i);
      const current = await first.read();
      assert.equal(current.revision, 1);
      assert.equal(current.eventCount, 1);
      assert.deepEqual(current.ledger.events.map(event => event.kind), ["consent"]);
    });
  });

  it("invalidates derived profile snapshots whenever the ledger revision changes", async () => {
    await withStores(async (_name, first) => {
      const initial = await first.append(consent());
      assert.equal(await first.writeDerivedProfile("profile:stable", { interests: ["romance"] }, initial.revision), true);
      assert.deepEqual(await first.readDerivedProfile("profile:stable"), { interests: ["romance"] });

      await first.append(impression("impression-event", "impression", "set", 0, 1, t1));
      assert.equal(await first.readDerivedProfile("profile:stable"), null);
      assert.equal(await first.writeDerivedProfile("stale-profile", { stale: true }, initial.revision), false);
    });
  });

  it("applies age and count retention without orphaning impression-linked interactions", async () => {
    await withStores(async (_name, first) => {
      await first.append(consent());
      await first.append(impression("impression-event-old", "impression-old", "set-old", 0, 1, t1));
      await first.append(interaction("interaction-old", "impression-old", t2));
      await first.append(retraction("retract-interaction-old", "interaction-old", "2026-12-15T10:02:30.000Z"));
      await first.append(impression("impression-event-new", "impression-new", "set-new", 0, 1, t3));
      const beforePrune = await first.read();
      assert.equal(await first.writeDerivedProfile("profile:retention", { cached: true }, beforePrune.revision), true);

      const result = await first.prune({
        olderThan: t0, maxEvents: 3, prunedAt: t4,
      });
      assert.equal(result.receipt.removedEventCount, 3);
      assert.equal(result.receipt.removedDerivedProfileCount, 1);
      assert.equal(result.snapshot.eventCount, 2);
      assert.equal(await first.readDerivedProfile("profile:retention"), null);
      assert.deepEqual(result.snapshot.ledger.events.map(event => event.eventId), [
        "consent-granted", "impression-event-new",
      ]);
      assert.equal(result.snapshot.revision, 6);
    });
  });

  it("keeps the exact event cap when the latest consent event must be retained", async () => {
    await withStores(async (_name, first) => {
      await first.append(consent());
      await first.append(impression("impression-event", "impression", "set", 0, 1, t1));
      const result = await first.prune({
        olderThan: t0, maxEvents: 1, prunedAt: t2,
      });
      assert.equal(result.snapshot.eventCount, 1);
      assert.deepEqual(result.snapshot.ledger.events.map(event => event.kind), ["consent"]);
    });
  });

  it("purges events and all derived profile records in one transaction", async () => {
    await withStores(async (_name, first) => {
      const withConsent = await first.append(consent());
      await first.append(impression("impression-event", "impression", "set", 0, 1, t1));
      const current = await first.read();
      assert.equal(await first.writeDerivedProfile("profile:stable", { private: "derived" }, current.revision), true);

      const purged = await first.purge(t2, current.revision);
      assert.equal(purged.receipt.removedEventCount, 2);
      assert.equal(purged.receipt.removedDerivedProfileCount, 1);
      assert.equal(purged.snapshot.eventCount, 0);
      assert.equal(purged.snapshot.revision, withConsent.revision + 2);
      assert.equal(await first.readDerivedProfile("profile:stable"), null);
      assert.deepEqual((await first.read()).ledger.events, []);
    });
  });

  it("rejects stale writes after another tab has advanced the ledger", async () => {
    await withStores(async (_name, first, second) => {
      const initial = await first.append(consent());
      await second.append(impression("impression-event", "impression", "set", 0, 1, t1));
      await assert.rejects(
        first.purge(t2, initial.revision),
        RecommendationLedgerRevisionConflictError,
      );
      assert.equal((await first.read()).eventCount, 2);
    });
  });
});
