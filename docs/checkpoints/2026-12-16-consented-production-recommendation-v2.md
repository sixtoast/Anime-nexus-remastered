# Consented production recommendation orchestration — 2026-12-16

## Objective

Add a strict consent-aware request boundary over the validated production catalogue runtime and the unified `recommendAnime` service. The general runtime supports cold-start recommendations without learning consent; this boundary is specifically for requests that use consented personal preference history.

## Implementation

- Added `lib/consented-production-recommendation.ts` with `runConsentedProductionRecommendation`.
- It validates catalogue context cardinalities and canonical identity/generation alignment.
- It reads the event ledger before preference projection and returns `consent-required` without invoking the scorer when recommendation-learning consent is inactive.
- It obtains profile and aggregate preferences through `RecommendationFeedbackService.buildPreferenceSnapshot`, using the exact ItemProfiles from the catalogue context and one request `asOf`.
- If a coherent snapshot cannot be obtained while consent remains active, it returns `preference-snapshot-unavailable` and does not score.
- It calls the existing `recommendAnime` service with explicit user eligibility, freshness, scorer, list and explanation policies.
- It reads the ledger again after scoring. If consent was withdrawn or the ledger revision changed during the request, it discards the computed recommendations and returns a typed `discarded` status.
- A ready result is returned only when the ledger revision still matches the exact preference snapshot revision and consent remains active.
- Added tests for inactive consent, successful composition, withdrawal during scoring, ledger mutation during scoring, unavailable coherent snapshots and as-of mismatch.

## Safety boundaries

- No HTTP route, UI, browser storage, auth, sync or user-data persistence.
- No default scorer, ranking weights or calibration claims.
- No user-state inference from ambiguous feedback events; blocked/hidden/seen/in-progress/deferred state remains an explicit caller input.
- No DB migrations/writes, catalogue activation, paid APIs or model inference.

## Validation

Pending exact-head CI. Do not merge until the library suite passes and quality logs show no new backend TypeScript errors beyond the known UI baseline.


## Exact-head CI validation

- PR #128 exact code/test head: `e0a4618ae4233de445fb1848a33a8af03509a37f`.
- Domain/library workflow run `49663849678`: **444/444 tests passed**, 0 failed.
- Quality workflow run `49663849733`: artwork analysis and artwork layout selector passed. Type-check failed only at the known unrelated UI baseline `app/anime/[id]/page.tsx:83` (TS2322, `ArtworkResolution` union not narrowed); no new backend TypeScript errors appeared. Build skipped after the baseline type-check failure.
- Main remained at `ed4ccaab68f76cecddbb4de2994601d00e51400f`; branch comparison was 5 ahead / 0 behind.
- Superseded PR #125 was closed without merging; its branch `backend/consented-recommendation-runtime` was reset to main and verified 0 ahead / 0 behind.
- No UI changes, DB migration/write, catalogue activation, identity mutation or scheduled ingestion occurred.


## Final merge and branch cleanup

- PR #128 merged by squash into `main` as `d6eff6ab8d40c11d153c0b72b453013bec36992a`.
- Exact code/test head `e0a4618ae4233de445fb1848a33a8af03509a37f`: Domain/library run `49663849678` passed **444/444**.
- Quality run `49663849733`: artwork analysis and layout selector passed; only failure was the known unrelated UI type error at `app/anime/[id]/page.tsx:83` (TS2322, `ArtworkResolution` union not narrowed). No new backend TypeScript errors. Build skipped because type-check failed.
- The only commit after the tested code/test head was the checkpoint documentation update `439de9902b0e1ffe79bd4e4a40ab3f0c84c7f30b`.
- Reset `backend/consented-production-recommendation-v2` to the merge commit and verified identical to `main` (0 ahead / 0 behind).
- No UI changes, HTTP route, DB migration/write, catalogue activation, identity mutation or scheduled ingestion occurred.
