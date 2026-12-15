# Catalogue export completeness checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/catalogue-export-completeness` (merged; reset to `main`)  
**Base:** `main` after PR #81  
**PR:** #82 — Enforce explicit AniList catalogue slice completeness  
**Merge commit:** `653f5676d3f15a61d96071398832689a9fd08fb4`  
**Scope:** Backend AniList benchmark export completeness and snapshot validation only. No UI changes.

## Audit findings

1. The exporter stored the configured page cap in `pagesRequested`, even when the slice stopped early because `hasNextPage` became false. That made requested and fetched page counts misleading.
2. A snapshot could be constructed and written without calling `validateAniListBenchmarkSnapshot`.
3. The snapshot validator allowed `hasNextPage=true` even when fewer than the configured maximum pages had been fetched, which describes an inconsistent stop rather than a page-limit truncation.
4. Repeated AniList IDs within a single sort slice could be silently deduplicated, hiding page overlap or pagination drift.
5. The required-ID slice checked missing IDs but did not reject unexpected IDs, duplicate results or an additional page.
6. The response parser did not enforce the requested per-page record bound or duplicate IDs within one page.

## Changes

- Record `pagesRequested` as the actual number of successfully fetched pages; keep `pagesPerSliceLimit` as the configured budget.
- Require `pagesRequested === pagesFetched`.
- Permit `hasNextPage=true` only when the configured page limit was reached. This makes a capped slice explicitly distinguishable from an exhausted slice.
- Reject repeated provider IDs within one slice while continuing to deduplicate identical records across different intentionally overlapping slices.
- Enforce each slice's record count against fetched page capacity.
- Validate every newly constructed snapshot before it is returned to the exporter for writing.
- Enforce the requested page size and reject duplicate IDs and empty pages that claim another page.
- Extract exact required-ID set validation: the returned records must match the requested IDs exactly, uniquely, with no missing/extra IDs and no additional page.
- Add regression tests for truncated/exhausted pagination semantics, page bounds, repeated IDs, page capacity and exact required-ID responses.
- Document the completeness semantics in `docs/OFFLINE_RECOMMENDATION_BENCHMARK.md`.

## Official provider references

- AniList Page documents the 5,000-entry page-depth limit: https://docs.anilist.co/reference/object/page
- AniList Page pagination uses page information: https://docs.anilist.co/guide/graphql/pagination
- AniList Page query documents a maximum perPage of 50: https://docs.anilist.co/reference/query

## Validation and merge

- Corrected-head GitHub Actions library suite: **301 passed, 41 suites, 0 failures**.
- Artwork analysis and artwork layout-selector checks passed.
- Application typecheck still fails only at the pre-existing unrelated `app/anime/[id]/page.tsx:83` ArtworkResolution mismatch; build skipped after typecheck failed. No UI files were changed.
- PR #82 merged by squash as `653f5676d3f15a61d96071398832689a9fd08fb4`.
- Feature branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
- No live AniList export was triggered and no catalogue file was written.
- No ranking weights, production catalogue or paid services changed.

## Next step

Continue the frozen-snapshot provenance audit, especially timestamp and query-fingerprint consistency between the exporter, benchmark manifest and annotation compiler. Then prepare the real frozen snapshot and blinded human annotations before any ranking-weight changes.
