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
