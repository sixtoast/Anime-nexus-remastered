# Browser storage capability diagnostics checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/storage-capability-diagnostics`  
**Scope:** Backend capability utility and tests. No UI integration or automatic permission prompts.

## Changes

- Add `lib/recommendation-storage-capabilities.ts`.
- Accept an injected StorageManager-like interface; do not access `navigator` or browser globals at module load.
- Report whether `estimate()`, `persisted()` and `persist()` are available.
- Return usage and quota as approximate origin-wide byte estimates, plus a ratio only when both values are valid.
- Represent unavailable or failed estimates/status checks as `null`, not zero or false.
- Keep diagnostics read-only. They never request persistent storage.
- Add a separate explicit `requestRecommendationStoragePersistence()` operation. It avoids repeating a request if persistence is already granted and reports unsupported/denied states honestly.
- Add tests for successful estimates, missing APIs, rejected diagnostic calls, no implicit permission request, explicit request and already-persisted behaviour.

## Browser-storage constraints

IndexedDB data is best-effort by default and can be evicted under storage pressure. The Storage API can estimate usage/quota and request persistent storage, but browser policy may deny the request. Quota/usage values are estimates, not guaranteed writable capacity. Private browsing can have different quotas and may delete data when the session ends.

This module only exposes capability information. It does not request persistence automatically, schedule retention, alter user settings or change the ledger's storage behaviour. A future product-level action can call the explicit request after explaining the trade-off to the user.

No UI, ranking, retrieval, cloud sync or paid services changed.
