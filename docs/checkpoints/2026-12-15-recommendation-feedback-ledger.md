# Recommendation feedback ledger checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/recommendation-feedback-ledger`  
**Scope:** Backend/domain event contract and pure ledger operations. No UI or persistence adapter changes.

## Design basis

Implements the recommendation specification's feedback/outcome ledger section. Events are append-only during normal operation, consent-gated, stable-ID keyed and linked to exact recommendation impressions. Repeated exposures remain separate. The ledger stores no account identifier or free-text personal data.

## Changes

- Add `lib/recommendation-event-ledger.ts` and focused tests.
- Model recommendation-learning consent grant/withdrawal as explicit events.
- Capture impression metadata: recommendation set, request/task, canonical item, rank, final position, engine version, retrieval sources and optional visible duration.
- Capture opens, saves, starts, progress, completion, rewatches, drops, explicit ratings, likes/dislikes, reason feedback, not-now and already-seen.
- Validate impression links and item identity; reject orphan or cross-item links.
- Identical event ID/payload is idempotent; conflicting event ID reuse is rejected.
- Corrections/undo append a retraction event; the original event remains in history and is removed from effective preference projections.
- Project eligible ledger events into the existing `PreferenceEvidence` contract. Impressions/opens remain exposure/unknown; completion remains consumption/neutral.
- Provide a purge operation as the deliberate exception to append-only history. A future persistence adapter must persist the empty ledger and delete derived preference profiles/caches as part of erasure.

## Deliberate boundaries

This is a pure, deterministic domain layer, not browser storage, account sync, analytics transport or UI integration. No event is persisted by this module. Consent policy version is recorded but no legal consent text or UI is introduced. Retention scheduling and physical deletion of derived stores remain persistence-adapter responsibilities.

No ranking weights or outcome predictions are changed. No UI files or paid services are touched.

## Validation

CI must verify event schema validation, consent gating and withdrawal/regrant, idempotency, repeated impressions, exact impression linkage, preference projection semantics, correction/retraction and purge behaviour.
