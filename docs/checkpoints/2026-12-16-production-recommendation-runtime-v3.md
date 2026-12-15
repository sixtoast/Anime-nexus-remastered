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
