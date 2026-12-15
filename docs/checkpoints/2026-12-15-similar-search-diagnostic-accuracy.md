# Similar-search candidate diagnostic correction checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/similar-search-diagnostic-accuracy`  
**Base:** `9edf548c890c424ffb86f50325bd3eca10014c65`  
**Scope:** Backend diagnostic accuracy only. No UI changes.

## Problem

The new `searchSimilarWithDiagnostics` method reported the size of the posting-union as `candidateProfileCount`. That union also contains the anchor profiles themselves, which are excluded before similarity scoring. This made the counter inconsistent with the relationship-search diagnostic and overstated the number of non-anchor profiles actually evaluated.

## Change

- Count non-anchor profiles after anchor exclusion and profile lookup, immediately before similarity evaluation.
- Keep `featurePostingVisitCount` unchanged; it continues to include every posting entry visited, including anchor entries and overlaps.
- Update the regression fixture from two union members to one non-anchor candidate profile.
- Clarify the diagnostic semantics in `docs/RETRIEVAL_CHANNEL_AUDIT.md`.

## Boundaries

No retrieval result, similarity score, ranking, quota, eligibility, UI, provider behaviour or dependency changed. This corrects an operational diagnostic only.

## Validation

- PR #95 library test workflow `49605473454`: **308 tests / 41 suites / 0 failures**.
- PR #95 quality workflow `49605473417`: artwork-layout tests passed; TypeScript check failed on the same pre-existing unrelated UI error `app/anime/[id]/page.tsx:83` (`ArtworkResolution` union not narrowed to the approved-artwork shape). The UI file was not changed.
- Merged squash commit: `84c62f4c1e66668f4c9c19fe17acf597ed36fa17`.
- The working branch was reset to the merge commit; all completed backend branches are synchronised to the latest `main` head after checkpoint updates.
