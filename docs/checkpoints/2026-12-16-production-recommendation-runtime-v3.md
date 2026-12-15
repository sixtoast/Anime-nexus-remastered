# Production recommendation runtime composition — 2026-12-16

## Objective

Compose the validated production catalogue runtime context and the revision-verified consented preference snapshot into the existing unified recommendation service.

## Architecture alignment

- Main now exposes `createProductionCatalogueRuntimeContext()`, which validates one immutable schema-v3 catalogue generation and materialises its index, ItemProfile map and generation-bound eligibility map together.
- Main also exposes `RecommendationFeedbackService.buildPreferenceSnapshot()`, which builds user profile and aggregate windows from one consented evidence projection, one `asOf`, one aggregation policy and one revision-verified ledger snapshot.
- The runtime must use both established boundaries instead of rebuilding catalogue maps itself or accepting raw preference evidence and a separate consent flag.
- Scoring remains injected and uncalibrated pending human-labelled evaluation.

## Implementation

- Added async `runProductionRecommendation` in `lib/production-recommendation-runtime.ts`.
- It calls `createProductionCatalogueRuntimeContext()` to obtain the validated local index, canonical ItemProfile map, generation-bound eligibility map, generation ID and identity revision from one snapshot hash.
- It calls `feedbackService.buildPreferenceSnapshot()` with the exact snapshot profiles and request timestamp.
- It validates the returned preference revision and timestamp. If the service returns null because consent is inactive/withdrawn or concurrent ledger mutation cannot be verified, the runtime builds an empty cold-start profile and aggregates rather than using stale or caller-supplied evidence.
- It passes all paired inputs into the single `recommendAnime` service. Eligibility freshness, user state, scorer, list and explanation policies remain explicit.
- Added async tests for composition, no-consent abstention, verified preference revision use, stale hard-constraint abstention before scoring, snapshot integrity, preference timestamp mismatch and deterministic repeatability.
- Reuses the newly merged catalogue runtime context instead of duplicating its index/profile/eligibility construction.
- Updated the recommendation engine specification with the production runtime composition boundary.

## Safety boundaries

- No UI changes, route creation, external provider calls, paid APIs or model inference.
- No production DB migration/write, identity mutation, catalogue activation or scheduled ingestion.
- No ranking weights or benchmark calibration; scorer remains injected.
- No preference evidence is used when the feedback service cannot return a consented, revision-verified snapshot.
- Unknown language, dub, content-warning and streaming availability facts remain unknown.

## Validation

Pending exact-head CI. Do not merge until library tests pass and quality logs show no new backend TypeScript errors beyond the known UI baseline.


## Exact-head CI validation

- Active PR #124 exact code/test head: `91bedfe2e1f357a13cb9b080609d11687ff74663`.
- Domain/library workflow run `49663189323`: **429/429 tests passed**, 0 failed.
- Quality workflow run `49663189150`: artwork analysis and artwork layout selector passed. Type-check failed only at the known unrelated UI baseline `app/anime/[id]/page.tsx:83` (TS2322, `ArtworkResolution` union not narrowed); no new backend TypeScript errors appeared. Build skipped after the baseline type-check failure.
- The first run exposed one test expectation that used outdated error wording; corrected it to assert the current explicit revision/timestamp validation contract. The exact-head rerun above passed.
- Main remained at `cd6a6f8ba7086c3bd5a62820a1b17fdb186abe9b`; branch comparison was 5 ahead / 0 behind with no merge conflict.
- PRs #120 and #123 were closed as superseded and their branches reset to main (0 ahead / 0 behind). PR #124 is the only active implementation.
- No UI changes, DB migration/write, identity mutation, catalogue activation or scheduled ingestion occurred.


## Final merge and branch cleanup

- PR #124 merged by squash into `main` as `62321fac60a7899823132958ba2084c7b1c4de9b`.
- Exact code/test head `91bedfe2e1f357a13cb9b080609d11687ff74663`: Domain/library run `49663189323` passed **429/429**.
- Quality run `49663189150`: artwork analysis and layout selector passed; only failure was the known unrelated UI type error at `app/anime/[id]/page.tsx:83` (TS2322, `ArtworkResolution` union not narrowed). No new backend TypeScript errors. Build skipped because type-check failed.
- The sole commit after the tested code/test head was the checkpoint documentation update `514b5c98b4b01afd042614bb7f0c2f1ffe023ffa`.
- Reset `backend/production-recommendation-runtime-v3` to merge commit and verified identical to `main` (0 ahead / 0 behind).
- No UI changes, production DB migration/write, identity mutation, catalogue activation or scheduled ingestion occurred.
