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


## Implementation progress

- Extended the canonical `runProductionRecommendation` feedback-service contract to permit a post-score ledger snapshot read.
- After a consented preference snapshot is used and `recommendAnime` completes, the runtime now re-reads the ledger.
- If consent is withdrawn, the runtime returns `status: "discarded"` with reason `consent-withdrawn`; if the revision changed, it returns `ledger-revision-changed`.
- Discarded results deliberately omit the computed recommendation payload.
- Cold-start behaviour is preserved: if no consented preference snapshot was used, the runtime returns the cold-start recommendation and does not perform an unnecessary post-score preference read.
- Added tests for stable revision, withdrawal during scoring, ledger mutation during scoring and cold-start without consent.
- Updated the recommendation engine specification.
- Pending exact-head CI. No production operation has been performed.


## Pull request

- PR #130 merged into `main` as `80c1c35435c76baf42c18a37cd38858359338b11`.
- No production operation has been performed.


## Final validation (source/test head `c514f55616a4e7b40abc9d081ba3307c2af8282a`)

- Domain/library tests: **448/448 passed**, 0 failed (run `49664292017`).
- Quality workflow: artwork analysis and layout selector passed. Type-check failed only on the known unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing); no new backend TypeScript errors were reported. Build was skipped after the baseline UI type-check failure (run `49664269026`).
- No DB migration/write, catalogue activation, API route or UI change.


## Merge and branch cleanup

- PR #130 merged by squash into `main` as `80c1c35435c76baf42c18a37cd38858359338b11`.
- Latest source/test head `c514f55616a4e7b40abc9d081ba3307c2af8282a`: 448/448 library tests passed; quality artwork analysis/layout passed; type-check had only the known unrelated UI baseline `ArtworkResolution` error and no new backend TS errors.
- Reset `backend/preference-consent-revalidation` to `main` and verified identical comparison (0 ahead / 0 behind).
- No production DB migration/write, catalogue activation, UI change or API route was performed.
