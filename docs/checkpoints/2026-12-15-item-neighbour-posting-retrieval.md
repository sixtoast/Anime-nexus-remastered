# Item-neighbour inverted-posting retrieval checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/item-neighbour-posting-retrieval`  
**Base:** `6e3bcf287e22aa690c990b5e1f77c0257d909e6a`  
**Scope:** Backend local-index item-neighbour retrieval only. No UI changes.

## Problem

`searchSimilar` previously scanned every indexed profile and computed weighted Jaccard similarity, even for items with no feature overlap with any anchor. Such items must have a zero score and cannot be returned.

## Change

- Build the candidate set from the union of the existing inverted feature postings for all known anchor features.
- Compute weighted Jaccard only for candidates in that union.
- Preserve the maximum similarity across anchors, evidence references, descending-score order, canonical-ID tie-break and limit behaviour.
- Keep `searchSimilar` as a hits-only compatibility wrapper.
- Add `searchSimilarWithDiagnostics` with anchor count, posting visits, candidate-profile count and index-profile count.
- Add a regression fixture with 24 unrelated catalogue profiles. The query should visit four feature-posting entries and evaluate two candidate profiles within a 27-profile index.
- Document the index behaviour and diagnostic semantics.

## Expected complexity

Similarity work is restricted to the union of anchor-feature postings rather than the entire catalogue. Posting visits may include duplicates across anchor features; candidate profile count is deduplicated. No wall-clock performance claim is made.

## Boundaries

- No recommendation ranking, scoring weights, channel quotas, candidate admission policy, eligibility, UI, provider calls or dependencies changed.
- The hits-only API remains available to current callers.

## Validation

- PR #92 library test workflow `49604061187`: **307 tests / 41 suites / 0 failures**.
- PR #92 quality workflow `49604061116`: artwork-layout tests passed; TypeScript check failed on the same pre-existing unrelated UI error `app/anime/[id]/page.tsx:83` (`ArtworkResolution` union not narrowed to the approved-artwork shape). The UI file was not changed.
- Merged squash commit: `6479148fbf5afd82dde64cd230d5ab2de9dfc794`.
- Branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
