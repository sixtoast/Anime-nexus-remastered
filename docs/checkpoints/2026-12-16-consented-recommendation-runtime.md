# Consented production recommendation orchestration — 2026-12-16

## Objective

Connect the already-merged production catalogue runtime context, coherent consented preference snapshot and pure recommendation service through one deterministic request orchestrator.

The orchestrator must not invent a scorer or policies. All ranking/list/explanation/freshness policies remain explicit caller inputs.

## Planned implementation

1. Accept a validated `ProductionCatalogueRuntimeContext`, recommendation request/time, user eligibility state and explicit scorer/list/explanation/freshness policies.
2. Read the recommendation ledger and require active recommendation-learning consent before projecting preferences.
3. Build profile and stable/recent/session aggregates through `RecommendationFeedbackService.buildPreferenceSnapshot`, using the exact ItemProfiles from the active catalogue generation.
4. If consent is absent or the preference snapshot cannot be verified after its bounded retries, do not call the scorer.
5. Run the existing `recommendAnime` service with the active runtime's index, profiles, eligibility metadata and generation ID.
6. Re-read the ledger after scoring. If consent was withdrawn or the ledger revision changed during the request, discard the computed result and return an explicit non-ready status. Never return recommendations based on a preference snapshot that is no longer the current consented revision.
7. Add tests for consent absence, unstable snapshot, successful composition, consent withdrawal during scoring and concurrent ledger mutation.
8. Document the boundary and update this checkpoint.

## Deliberate boundaries

- No HTTP route, UI, browser storage, auth, sync or user-data persistence added.
- No default scoring policy, ranking weights, calibration claims or production scorer.
- No user-state inference from events whose semantics are not explicitly represented; blocked/hidden/seen/in-progress/deferred state remains an explicit input from the caller.
- No DB migrations/writes, catalogue activation, paid APIs or model inference.

## Acceptance criteria

- No scorer invocation without a coherent consented preference snapshot.
- Catalogue and eligibility maps always share one generation ID.
- Preference profile and aggregates share one verified ledger revision and exact as-of timestamp.
- Any consent withdrawal or ledger revision change during scoring discards the result.
- All library tests pass and quality contains no new backend TS errors beyond the known UI baseline.
- Merge only after exact-head CI; reset branch and verify 0 ahead / 0 behind.


## Implementation progress

- Added `lib/consented-production-recommendation.ts`, which composes the validated catalogue runtime context, coherent feedback-service preference snapshot and existing `recommendAnime` function.
- Requires explicit eligibility freshness, scoring, list and explanation policies; retrieval, preference aggregation and taste-cluster policies remain optional caller overrides.
- Checks recommendation-learning consent before building preferences; does not invoke the scorer if consent is absent or a coherent preference snapshot cannot be obtained.
- Uses the exact active catalogue ItemProfiles to build stable/recent/session preferences and requires the preference snapshot as-of time to match request time.
- Re-reads the ledger after scoring. If consent is withdrawn or ledger revision changes, the computed result is discarded and no recommendation payload is returned.
- Blocked/hidden/seen/in-progress/deferred state remains an explicit caller input; no unsupported inference from ledger events was introduced.
- Added tests for no consent, successful composition, consent withdrawal during scoring, concurrent ledger mutation, unavailable preference snapshots and as-of mismatch.
- Pending CI. No HTTP route, UI, default scorer, ranking weights or production persistence added.


## Pull request

- Draft PR #125: https://github.com/sixtoast/Anime-nexus-remustered/pull/125
- Exact-head CI is pending. No production operation has been performed.


## First CI feedback

- Library suite passed **428/428**.
- The quality type-check reported one new test-only implicit-any error in the fake feedback service's `buildPreferenceSnapshot` input, in addition to the known unrelated UI baseline error. The fake input is now explicitly typed; exact-head quality rerun is pending.
