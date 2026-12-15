# AniList canonical record hydration checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/anilist-canonical-record-hydration`  
**Base:** `main` after PR #86  
**Scope:** Benchmark catalogue exporter and snapshot consistency only. No UI changes.

## Failed workflow evidence

- Workflow run: https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49596591940
- The previous null-ID-filter failure did not recur; all 30 discovery pages completed (10 popularity, 10 score, 10 ID-descending).
- Snapshot construction then failed closed: AniList record `9253` had different mapped provider facts across overlapping catalogue slices.
- No snapshot, prepared run, reviewer pool or artefact was produced.
- The exact differing fields are not available in the failed run output, so this checkpoint does not assume which field changed.

## Root cause class

The three catalogue slices are fetched sequentially. AniList fields such as scores, popularity, favourites and metadata can change between requests. The same record can therefore be returned with different facts by two otherwise valid slice queries. The existing cross-slice guard correctly rejected the mixed snapshot; weakening that guard or choosing whichever copy arrived first would hide the inconsistency.

## Repair

- Keep the original three discovery slices and all their pagination/completeness checks.
- After discovery (and any optional exact required-ID slice), collect the unique discovered AniList IDs.
- Re-fetch those IDs in exact batches of at most 50 using the non-null ID-filter query.
- Enforce exact set equality for every hydration batch: no missing IDs, extras, duplicates or additional page.
- Replace every occurrence of a discovered ID in every slice with the same canonical hydrated record.
- Preserve the snapshot builder's strict conflicting-duplicate rejection as a final invariant.
- Keep request pacing/retry handling for every hydration request.
- Add regression tests proving conflicting discovery copies are normalised to one canonical response and missing, extra or duplicate hydration records fail closed.

The canonical pass adds one exact-ID request per 50 unique discovered records. With the workflow's bounded catalogue depth, this remains within the 20-minute job timeout under the existing pacing, subject to provider retries and rate limits.

## Merge and validation

- PR #87 merged to `main` by squash: https://github.com/sixtoast/Anime-nexus-remustered/pull/87
- Merge commit: `142c78ffa5b582312340c11bb3d6b94dc69e713a`.
- Domain/library tests passed: **305 tests, 41 suites, 0 failures**. [PR workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49598038103).
- Artwork analysis and artwork layout-selector checks passed.
- Application typecheck remains blocked only by the known unrelated `app/anime/[id]/page.tsx:83` ArtworkResolution mismatch; the build was skipped. No UI files were changed.
- The failed workflow run was not automatically rerun. A fresh live export is still required to verify the canonical hydration against AniList.

## Branch hygiene

- Feature branch `backend/anilist-canonical-record-hydration` was reset to the merge commit after PR #87.
- Branch `backend/anilist-canonical-record-hydration` was reset again after the checkpoint update; comparison against `main` verified **0 ahead / 0 behind**.

No ranking weights, production profiles, paid services or UI files changed.
