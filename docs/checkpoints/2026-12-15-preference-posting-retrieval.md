# Preference retrieval inverted-posting optimisation checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/preference-posting-retrieval`  
**Base:** `3a6220f530303409842c23669f95ff2a5642e72d`  
**Scope:** Backend local-index preference retrieval only. No UI changes.

## Problem

`searchByPreferenceProfile` previously iterated the entire catalogue profile map for every positive preference channel, checking whether each profile contained the requested feature. The index already maintained an inverted `featurePostings` map, so this repeated full-catalogue scan discarded the main efficiency benefit of the index for sparse preference queries.

## Change

- Traverse only the posting list for each positive preference channel.
- Preserve the same channel construction, candidate union, multi-feature breadth-first ordering, stable canonical-ID tie-break and truncation behaviour.
- Add `featurePostingVisitCount` to preference-search diagnostics. It counts posting entries visited across all channels; it is an operational work counter, not a relevance score.
- Add a regression assertion showing that a three-channel query visits four matching postings in the fixture rather than scanning all profiles per channel.
- Document the diagnostic and intended scaling behaviour in `docs/RETRIEVAL_CHANNEL_AUDIT.md`.

## Expected complexity

The lookup traversal changes from repeatedly scanning all profiles for each channel to visiting the sum of the matching feature-posting list lengths. Candidate aggregation and deterministic ordering remain unchanged. This is an algorithmic reduction in lookup work; no wall-clock performance claim is made without catalogue-scale benchmark measurements.

## Boundaries

- No ranking weights, candidate quotas, retrieval channel order, scoring, eligibility, UI or provider behaviour changed.
- No paid inference or new dependency introduced.
- Benchmark relevance claims remain blocked on the real frozen-catalogue and human-labelled evaluation.

## Validation

- PR #91 library test workflow `49603510746`: **307 tests / 41 suites / 0 failures**.
- PR #91 quality workflow `49603510638`: artwork-layout tests passed; TypeScript check then failed on the pre-existing unrelated UI error `app/anime/[id]/page.tsx:83` (`ArtworkResolution` union not narrowed to the approved-artwork shape). The UI file was not changed as part of this PR.
- Merged squash commit: `6e3bcf287e22aa690c990b5e1f77c0257d909e6a`.
- Branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
