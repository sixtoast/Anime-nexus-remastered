# AniList filtered-ID pagination correction — 2026-12-16

## Trigger

The manually dispatched **Offline recommendation benchmark** workflow fetched all three bounded catalogue slices and all seven explicit anchor records, but the exporter stopped with:

`AniList returned an unexpected additional page for the required-ID slice`

The provider response contained the seven requested records while reporting `pageInfo.hasNextPage=true`. The same exact-ID assertion is also used by canonical hydration batches.

## Diagnosis

The exporter treated `Page.pageInfo.hasNextPage` as authoritative for an ID-filtered query. That flag is not a sufficient completeness test for this observed response. The required-ID and canonical hydration requests are bounded to at most 50 explicit IDs and request `perPage=50`; completeness is instead established by validating that the returned IDs are unique and exactly equal to the requested set, with no missing or unexpected IDs.

The fix does not weaken the catalogue checks:
- malformed page metadata is still rejected by the response parser;
- page size remains capped at 50;
- requested IDs must be 1–50 unique positive safe integers;
- duplicate, missing, unexpected, or extra media IDs still fail the exact-set check.

## Changes on this branch

- `lib/anilist-benchmark-response.ts`: exact-ID assertion now validates the ID set without rejecting solely on the provider's `hasNextPage` flag.
- `lib/anilist-benchmark-response.test.ts`: covers a response where the provider reports `hasNextPage=true` while returning the complete exact requested ID set; all missing/extra/duplicate-ID checks remain.
- `scripts/export-anilist-benchmark-snapshot.ts`: updates required-anchor and canonical hydration call sites to use the exact-set assertion.

## Safety and scope

- No ranking code, weights, production catalogue, user preference data, Neon schema, UI, or paid service changes.
- Benchmark remains public-catalogue-only and offline after snapshot export.
- No benchmark artifact or human labels were produced by the failed run.
- Do not calibrate ranking until two independent blinded reviews and any adjudication are complete.

## Validation still required

1. GitHub Actions library/domain tests must pass for the new assertion and exporter.
2. Quality workflow may still report the separately known `app/anime/[id]/page.tsx:83` ArtworkResolution type error; confirm it remains unrelated.
3. Re-run the manual workflow after the fix merges and confirm the reviewer-packet artifact is uploaded.
4. Continue with separate reviewer pools, agreement analysis, adjudication, and ranking evaluation only after a successful artifact is available.

## CI correction note

The first PR #135 library run executed 456 tests and exposed one stale test expectation: it still expected the removed `hasNextPage` rejection. That expectation was removed, and the regression test title was clarified. The underlying exact-ID negative cases remain. The corrected commit is now on the PR branch; wait for a fresh Actions run before merging.
