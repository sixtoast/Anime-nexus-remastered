# Constant-time feature posting diagnostics checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/constant-time-index-diagnostics`  
**Base:** `8575483384bc50923c60793f301aeaa8e3919547`  
**Scope:** Backend local-index diagnostics only. No UI changes.

## Problem

The `LocalAnimeIndex.diagnostics` getter calculated `postingCount` by reducing every feature posting set. Preference-profile retrieval reads this getter on every request to include `indexPostingCount` in its diagnostics. Consequently, an otherwise posting-based retrieval request still performed a full traversal of the feature index.

## Change

- Maintain a private `featurePostingCount` while inserting unique profile-feature memberships during index construction.
- Increment only when the posting set does not already contain that profile ID.
- Return the maintained counter from the diagnostics getter.
- Add a regression test covering shared features across three profiles, exact posting totals, and repeated diagnostic reads.
- Document why this counter must remain constant-time.

## Expected complexity

Reading `diagnostics.postingCount` is now O(1), rather than O(number of feature postings). Index construction remains responsible for the one-time counter updates. No wall-clock performance claim is made.

## Boundaries

- No retrieval candidate sets, scoring, feature aggregation, preference channel logic, ranking weights, quotas, UI, provider behaviour or dependencies changed.
- Existing diagnostic field names and values are preserved.

## Validation

- PR #96 library test workflow `49606137402`: **309 tests / 41 suites / 0 failures**.
- PR #96 quality workflow `49606137493`: artwork-layout tests passed; TypeScript check failed on the same pre-existing unrelated UI error `app/anime/[id]/page.tsx:83` (`ArtworkResolution` not narrowed to the approved-artwork shape). The UI file was not changed.
- Merged squash commit: `99af9120f231caf6efca6c3d7a720957988e5443`.
- Branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
