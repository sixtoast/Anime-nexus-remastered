# Relationship-graph adjacency retrieval checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/relationship-posting-retrieval`  
**Base:** `0d99d132b3d58043f7aaf388acbdcbee353b9cd1`  
**Scope:** Backend local-index relationship retrieval only. No UI changes.

## Problem

`searchRelated` read outgoing relationships from each anchor, but found incoming relationships by scanning every indexed profile for every anchor. This made reverse graph lookup proportional to catalogue size despite relationships being sparse.

## Change

- Build a reverse adjacency map keyed by relationship target while constructing the local index.
- Resolve outgoing edges from the anchor profile and incoming edges from the reverse adjacency map.
- Preserve conflict filtering, caller-supplied relation filters, minimum confidence, target existence checks, deduplication, maximum confidence, evidence refs, relation types, score order, canonical-ID tie-break and limit.
- Keep `searchRelated` as a hits-only compatibility wrapper.
- Add `searchRelatedWithDiagnostics` reporting anchor count, relationship edge visits, non-anchor candidate profile count and index profile count.
- Add a regression fixture with 24 unrelated profiles and both forward and reverse edges; it expects two edge visits and one candidate profile.
- Document adjacency and diagnostic semantics.

## Expected complexity

Reverse lookup is restricted to incoming edges for the queried anchor IDs. Outgoing edges are read directly from the anchor profiles. Edge-visit diagnostics count all inspected edges, including conflicted or caller-filtered edges. No wall-clock performance claim is made.

## Boundaries

- No relationship semantics, recommendation ranking, scoring weights, quotas, eligibility, UI, provider behaviour or dependencies changed.
- Existing hits-only API remains available.

## Validation

- PR #94 library test workflow `49605018468`: **308 tests / 41 suites / 0 failures**.
- PR #94 quality workflow `49605018398`: artwork-layout tests passed; TypeScript check failed on the same pre-existing unrelated UI error `app/anime/[id]/page.tsx:83` (`ArtworkResolution` union not narrowed to the approved-artwork shape). The UI file was not changed.
- Merged squash commit: `9edf548c890c424ffb86f50325bd3eca10014c65`.
- Branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
