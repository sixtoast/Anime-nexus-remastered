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
