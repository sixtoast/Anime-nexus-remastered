# Preference consent revalidation during recommendation scoring — 2026-12-16

## Objective

Harden the already-merged `runProductionRecommendation` runtime against consent withdrawal or ledger mutation that occurs after a preference snapshot is built but while scoring/list optimisation is running.

Preserve the existing cold-start contract: when no consented preference snapshot is available, the runtime may still recommend from explicit request intent and the catalogue, but must not use preference evidence.

## Planned implementation

1. Extend the runtime's injected feedback service contract to allow a post-score ledger snapshot read.
2. Keep the existing preference snapshot construction and revision verification unchanged.
3. Only when a consented preference snapshot was used, re-read the ledger after scoring.
4. If learning consent is now absent, return a `discarded/consent-withdrawn` result without the recommendation payload.
5. If the ledger revision differs from the preference snapshot revision, return `discarded/ledger-revision-changed` without the recommendation payload.
6. Preserve ready cold-start results when no consented snapshot was used; no unnecessary post-score preference read is required.
7. Add tests for stable consent, withdrawal during scoring, ledger mutation during scoring and no-consent cold start.
8. Update runtime docs/checkpoint.

## Safety boundaries

- No second runtime layer or duplicate API route.
- No scorer/ranking changes; scorer remains injected.
- No user-data persistence, UI, browser storage or auth changes.
- No DB migrations/writes, catalogue activation, paid APIs or inference.
- A discarded result must not include the computed recommendation.

## Acceptance criteria

- Personalised results are returned only if the same consented ledger revision remains current after scoring.
- Consent withdrawal during scoring suppresses the result.
- Cold-start recommendations remain available without using preference evidence.
- Library tests pass; quality has no new backend TS errors beyond the known UI baseline.
- Merge only after exact-head CI; reset branch and verify 0 ahead / 0 behind.
