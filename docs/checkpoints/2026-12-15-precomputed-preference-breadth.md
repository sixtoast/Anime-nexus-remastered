# Precomputed preference breadth ordering checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/precompute-preference-breadth`  
**Base:** `3e42d797c538cdb23c506f1aa25564f2a3a1387d`  
**Scope:** Backend preference-retrieval ordering efficiency only. No UI changes.

## Problem

The breadth-first preference candidate sort computed the distinct matched-feature count inside its comparator. Sorting invokes the comparator repeatedly, so the same candidates repeatedly allocated temporary arrays and Sets to recompute invariant metadata.

## Change

- Precompute each candidate's distinct matched-feature count once after candidate collection.
- Sort using that cached count, then matched channel count, then canonical ID.
- Preserve the exact breadth-first ordering contract.
- Extend the existing multi-interest fixture to assert the complete deterministic order and matched-feature counts.
- Document the ordering and its tie-breaks.

## Expected complexity

Distinct-feature counting is performed once per candidate rather than repeatedly during O(C log C) comparisons. Sorting remains O(C log C); this change reduces repeated allocation and repeated feature-count work. No wall-clock performance claim is made.

## Boundaries

- No candidate membership, channel contributions, retrieval limits, scoring, ranking weights, quotas, UI, provider behaviour or dependencies changed.

## Validation

- PR #97 library test workflow `49606620953`: **309 tests / 41 suites / 0 failures**.
- PR #97 quality workflow `49606621067`: artwork-layout tests passed; TypeScript check failed on the same pre-existing unrelated UI error `app/anime/[id]/page.tsx:83` (`ArtworkResolution` not narrowed to the approved-artwork shape). The UI file was not changed.
- Merged squash commit: `f6c319cf051bc11403b15e81a7a74cffd7f541a9`.
- Branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
