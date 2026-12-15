# Recommendation feedback service and transfer checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/feedback-service-export-import`  
**Scope:** Backend service boundary, validated export/import and tests. No UI or account-sync work.

## Changes

- Add `lib/recommendation-feedback-service.ts` as the orchestration boundary over the ledger store and the existing `buildUserPreferenceProfile` projection.
- Centralise consent grant/withdrawal, event recording, evidence projection, profile building, retention, erasure and export/import behind one service contract.
- Profile building returns no profile while recommendation-learning consent is withdrawn or absent.
- Preserve the existing evidence semantics: exposure remains unknown, completion remains consumption/neutral, and only evidence mapped by the domain layer can influence preference direction.
- Add a versioned export envelope containing the ledger, export timestamp and source revision. It contains no account identifier or device fingerprint.
- Validate export envelope schema, timestamp, source revision, event schema, unique event IDs, consent ordering, impression links and retraction rules before accepting imported data.
- Add an atomic store-level `replace` operation. It validates the complete imported ledger before opening the transaction, then replaces events, advances the local revision and clears all derived profile data in one IndexedDB transaction.
- Require the caller to supply the current local revision for import, preventing a stale import from overwriting newer local activity.
- Add tests for consent-aware profile projection, export/import round-trip, malformed export rejection, duplicate event IDs and stale import conflicts.

## Boundaries

- Import is an explicit full replacement, not a merge. The caller must confirm this action at the product layer before invoking it.
- The exported source revision is provenance metadata only; import always advances the target store's own revision.
- No account identity, cloud sync, UI integration, ranking changes or paid services are introduced.
- No free-text notes are captured in the event model.

## Validation

CI should run the full library suite, including the service and IndexedDB persistence tests. The existing unrelated UI type-check failure remains out of scope.
