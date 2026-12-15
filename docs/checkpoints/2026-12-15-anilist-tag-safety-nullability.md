# AniList tag-safety nullability checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/anilist-tag-safety-nullability` (merged; reset to `main`)  
**Base:** `main` after cross-slice snapshot integrity PR #79  
**PR:** #80 — Fail closed on unknown AniList tag safety metadata  
**Merge commit:** `4d9db12bf4ddd9020351411095879f4980c570e0`  
**Scope:** Backend benchmark profile safety only. No UI changes.

## Audit finding

The official AniList MediaTag schema declares `rank`, `category`, `isAdult`, `isGeneralSpoiler` and `isMediaSpoiler` as nullable fields. The benchmark type previously represented category/rank/flags as always populated. The profile builder used truthiness checks for the three safety flags, so a runtime `null` flag could be treated like `false` and a tag with unknown safety metadata could enter safe lexical facts or inferred features.

Official schema references:
- https://docs.anilist.co/reference/object/mediatag
- https://docs.anilist.co/reference/object/media

## Changes

- Align the benchmark tag type with nullable provider fields.
- Require all three safety flags to be explicitly `false` before a tag is admitted to lexical facts or feature inference.
- Require a non-null relevance rank before a tag is admitted to lexical facts or used to scale inferred features.
- Add a regression test with unknown adult status, unknown general-spoiler status, unknown media-spoiler status and unknown relevance rank. The test asserts that none of these tags enter lexical facts or inferred features.

## Validation and merge

- Corrected-head GitHub Actions library suite: **289 passed, 40 suites, 0 failures**.
- Artwork analysis and artwork layout-selector checks passed.
- Application typecheck still fails only at the pre-existing unrelated `app/anime/[id]/page.tsx:83` ArtworkResolution mismatch; build skipped after typecheck failed. No UI files were changed.
- PR #80 merged by squash as `4d9db12bf4ddd9020351411095879f4980c570e0`.
- Feature branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
- No ranking weights, production catalogue or paid services changed.

## Next step

Continue the provider-boundary audit, prioritising GraphQL response validation and frozen-snapshot provenance. Then enable the real benchmark run, prepare blinded independent annotations, and evaluate retrieval/ranking metrics before changing ranking weights.
