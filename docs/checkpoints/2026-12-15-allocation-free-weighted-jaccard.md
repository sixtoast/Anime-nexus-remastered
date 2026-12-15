# Allocation-free weighted-Jaccard checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/allocation-free-weighted-jaccard`  
**Base:** `eb1d5a31d0556a726ffe400dbd27dfb53e93bafd`  
**Scope:** Backend item-neighbour similarity calculation only. No UI changes.

## Problem

Each weighted-Jaccard comparison allocated a temporary Set containing the union of both feature maps' keys. This happens inside the anchor/candidate comparison loop, so the same candidate's feature-key union was repeatedly materialised for every anchor.

## Change

- Iterate the left feature map once, adding shared and left-only weighted min/max contributions.
- Iterate the right feature map only for keys absent from the left map, adding right-only union contributions.
- Remove the temporary union Set allocation.
- Add a regression fixture where candidates share one of two equally weighted anchor features; both must retain an exact similarity of 0.5.
- Document the equivalent min/max calculation.

## Expected complexity

The calculation remains O(|left| + |right|) but uses O(1) auxiliary space rather than allocating a union Set per comparison. No wall-clock performance claim is made.

## Boundaries

- No feature weighting, confidence/coverage multiplication, score formula, candidate admission, evidence provenance, ranking, quotas, UI, provider behaviour or dependencies changed.

## Validation

- PR #98 library test workflow `49607068804`: **310 tests / 41 suites / 0 failures**.
- PR #98 quality workflow `49607068914`: artwork-layout tests passed; TypeScript check failed on the same pre-existing unrelated UI error `app/anime/[id]/page.tsx:83` (`ArtworkResolution` not narrowed to the approved-artwork shape). The UI file was not changed.
- Merged squash commit: `6f80712986144884ebe25e4b1082d960e2f79b69`.
- Branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
