# Consent-revocation profile consistency checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/consent-profile-revocation-guard-v2`  
**Scope:** Feedback service concurrency/privacy guard. No UI, ranking or retrieval changes.

## Finding

The IndexedDB ledger serialises writes and exposes monotonic revisions. The feedback service's `preferenceEvidence()` path already detects a concurrent ledger update before caching its projection. However, `buildProfile()` previously read a consented snapshot and returned its derived profile without checking whether another tab had changed the ledger during profile construction.

A concurrent consent withdrawal could therefore leave one in-flight profile build returning evidence from the pre-withdrawal snapshot.

## Change

- Verify the ledger revision after every preference-profile build.
- If the revision is unchanged, return the profile built from that snapshot.
- If another tab changed the ledger, retry from the latest snapshot.
- If the latest snapshot has withdrawn consent, return no profile immediately.
- Bound retries to three snapshots; under sustained cross-tab writes, fail closed rather than return an unverified profile.
- Preserve existing deterministic profile-building logic and evidence semantics.

## Tests

- Simulate consent withdrawal between the initial read and verification read; assert the build returns `null`.
- Simulate a new interaction arriving during profile construction; assert the service retries and returns a profile containing the newer evidence.
- Existing service and IndexedDB tests remain in the same suite.

## Boundaries

- This narrows the race window but cannot provide a global lock across arbitrary synchronous profile computation and a later tab write. The result is revision-verified at the end of the build.
- No change to consent event retention, export/import, ranking weights, list optimisation, UI or external services.
