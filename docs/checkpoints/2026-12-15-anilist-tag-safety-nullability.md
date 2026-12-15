# AniList tag-safety nullability checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/anilist-tag-safety-nullability`  
**Base:** `main` after cross-slice snapshot integrity PR #79  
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
- Add regression coverage for unknown adult, general-spoiler, media-spoiler and relevance-rank fields.

## Validation

- GitHub Actions validation pending.
- No ranking weights, production catalogue, UI or paid services changed.
- The known unrelated application typecheck issue at `app/anime/[id]/page.tsx:83` remains out of scope.

## Next step

Run the library tests and quality checks. If they pass, merge, reset the feature branch to `main`, and verify zero ahead/behind. Continue the provider-boundary audit only after this safety invariant is secured.
