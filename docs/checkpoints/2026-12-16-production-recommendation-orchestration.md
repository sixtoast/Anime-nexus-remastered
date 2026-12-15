# Production recommendation request orchestration — 2026-12-16

## Objective

Connect the validated active catalogue runtime context and the coherent consented preference snapshot to the existing single recommendation service. Ensure all catalogue structures and user preference projections used by one request share the same generation, request timestamp and evidence policy.

## Planned implementation

1. Add a production orchestration function accepting a validated `ProductionCatalogueRuntimeContext`, a feedback service exposing `buildPreferenceSnapshot`, request, user state, freshness policy and explicit scorer/list/explanation policies.
2. Build the consented preference snapshot using the exact ItemProfiles from the supplied runtime generation and the request's `now`.
3. If consent is absent or the ledger cannot provide a stable verified snapshot, construct an empty content-only preference context from empty evidence; do not reuse stale personal evidence.
4. Require the preference snapshot's `asOf` to match request `now` and its ledger revision to be valid.
5. Invoke the existing `recommendAnime` service with the runtime's index, ItemProfile map, eligibility map and exact catalogue generation ID.
6. Return the recommendation result together with catalogue generation/identity revision and preference snapshot revision/personalisation mode for auditability.
7. Keep scorer, list and explanation policies explicit and injected. No default scoring weights or calibration.
8. Add tests for consented profile composition, content-only fallback, generation-bound inputs, stale/invalid preference snapshot rejection and explicit policy requirements.
9. Update architecture/checkpoint docs.

## Safety boundaries

- Backend/domain only; no UI or API route.
- No database writes, migrations, catalogue persistence or activation.
- No new preference signals or automatic inference.
- No scorer weights, benchmark labels or tuning changes.
- Consent withdrawal or unstable ledger reads must never fall back to stale personal evidence; they fall back to empty content-only context.
- The one recommendation service remains the only ranking orchestration boundary.

## Acceptance criteria

- Every request uses index, profiles and eligibility records from one exact catalogue generation.
- The preference profile and aggregates are generated from the same consented ledger revision and request timestamp.
- No consent yields an empty content-only profile without accessing stale personal data.
- Ranking requires an explicitly supplied scoring/list/explanation policy bundle.
- Library suite passes; quality logs contain no new backend TypeScript errors beyond the known UI baseline issue.


## Implementation on feature branch

- Added `lib/production-recommendation-orchestration.ts` with `recommendFromProductionCatalogue()`.
- Validates that the runtime index, ItemProfile map and eligibility map have matching counts and canonical IDs, and that every eligibility record is bound to the exact catalogue generation ID.
- Requests one consent-verified preference snapshot using the exact ItemProfiles from that runtime generation and the request's `now`.
- Validates preference ledger revision and timestamp consistency before using consented personalisation.
- If consent is absent or the ledger cannot provide a stable snapshot, constructs an empty content-only profile/aggregate pair. It never reuses stale personal evidence.
- Calls the existing `recommendAnime()` service with the runtime's index/maps/generation ID and explicit freshness, scorer, list and explanation policies.
- Returns catalogue generation/identity revision and preference snapshot revision/personalisation mode with the service result.
- Added tests for consented integration, content-only fallback, timestamp mismatch rejection and generation mismatch rejection.
- Updated `docs/RECOMMENDATION_ENGINE_SPEC.md`.

## Validation

Pending exact-head CI. No database, catalogue or production operation has been performed.


## Final validation and merge

- PR #132 merged by squash into `main` as `2da508534c131c748589e2d1299c1f96933d4143`.
- Exact tested PR head: `f7af59bac2696c3b7c817d20fb326ba559d3dc3e`.
- Domain/library workflow run `49664900762`: **452/452 passed**, 0 failed.
- Quality workflow run `49664900793`: artwork analysis and artwork layout selector passed; type-check failed only on the known unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing). No new backend TypeScript errors were reported; application build skipped because the type-check failed.
- Vercel deployment status remains rate-limited for 24 hours; this is separate from GitHub Actions validation.
- No UI, route, DB migration application, database write, catalogue persistence/activation or scheduled job occurred.
