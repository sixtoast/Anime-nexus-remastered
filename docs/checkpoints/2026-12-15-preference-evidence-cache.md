# Preference evidence cache checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/preference-evidence-cache`  
**Scope:** Backend service/cache integration only. No UI or ranking changes.

## Changes

- Integrate the existing IndexedDB derived-profile cache into `RecommendationFeedbackService.preferenceEvidence()`.
- Cache key is versioned as `preference-evidence:v1`.
- Cache records are tagged with the exact ledger revision by the store.
- A cache hit is accepted only when its source revision still matches the current ledger revision.
- A cache miss projects evidence from one ledger snapshot and attempts to write it against that snapshot's revision.
- If another tab changes the ledger between read and cache write, the write is rejected and the service re-reads the latest ledger before returning a fresh projection.
- Consent withdrawal returns no preference evidence; appends, imports, retention and erasure already clear derived cache records atomically.
- Add tests confirming the cache is created, invalidated by new events and rebuilt from the new ledger revision.

## Boundaries

- Only deterministic preference evidence is cached. User profiles are not cached because their result also depends on item-profile snapshots and policy versions, which need an explicit versioned cache key.
- Cache is local to the same-origin IndexedDB database; no cross-device sync.
- No ranking weights, UI, paid services or AI inference changes.
