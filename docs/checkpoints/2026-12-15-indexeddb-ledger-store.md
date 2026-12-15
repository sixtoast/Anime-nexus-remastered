# IndexedDB recommendation ledger store checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/indexeddb-ledger-store`  
**Scope:** Backend persistence adapter only. No UI, cloud sync or paid services.

## Design basis

Implements the recommendation specification's local-first feedback/outcome ledger requirement. The pure event model remains in `lib/recommendation-event-ledger.ts`; this adapter persists it without coupling the domain layer to browser globals.

## Implementation

- Add `lib/recommendation-event-ledger-store.ts`.
- Use an explicitly injected `IDBFactory`, so importing the module is safe during server-side rendering.
- Create a versioned same-origin IndexedDB database with separate `events`, `meta` and `derivedProfiles` object stores.
- Store events in insertion order using an IndexedDB-generated sequence key and enforce unique event IDs with a unique index.
- Implement atomic append across the event, metadata and derived-profile stores. A successful append updates the revision and clears derived profile snapshots in the same transaction.
- Use IndexedDB read/write transaction scheduling to serialise overlapping writes across independent connections/tabs. Optional expected revisions provide optimistic concurrency; stale writes fail with a typed conflict error.
- Keep identical event-ID/payload retries idempotent, including retries carrying an older expected revision.
- Derived profiles are tagged with the exact ledger revision they were computed from. Stale writes are rejected, stale reads return null, and ledger changes physically clear cached profiles atomically.
- Add explicit retention with caller-supplied cutoff, maximum event count and prune timestamp. The latest consent state is retained even when older than the cutoff; the cap includes that consent event. Interactions whose impression was pruned and retractions whose target was pruned are also removed.
- Retention clears derived profiles in the same transaction as event removal.
- Purge clears both event history and all derived profile records in one transaction, advances the revision and returns a non-identifying receipt.

## Tests

Added `lib/recommendation-event-ledger-store.test.ts` covering:
- persistence across independent database connections;
- serialised concurrent writes and stale revision conflicts;
- idempotent retries;
- derived profile invalidation and stale-write rejection;
- age/count retention and impression-link integrity;
- exact retention cap while preserving consent;
- atomic event and derived-profile purge;
- stale destructive-write rejection.

The test runner uses Node 22's IndexedDB implementation; no extra dependency was added.

## Boundaries and limitations

- This is browser-origin-local storage, not cross-device sync or a cloud database.
- The module is not wired into a page, component or application lifecycle; no UI files are changed.
- Retention is an explicit operation. A later application/service integration must choose the policy and schedule it; no arbitrary retention duration is silently imposed here.
- IndexedDB remains subject to browser storage quotas, private-browsing behaviour and possible eviction. This adapter does not claim guaranteed disk durability or encryption.
- Derived profile storage is a revision-bound cache contract, not a new preference-profile schema.
- Database migration beyond schema version 1 remains future work.

No ranking weights, candidate retrieval, UI or AI inference behaviour changes.
