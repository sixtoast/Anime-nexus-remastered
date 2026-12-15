# Cross-slice AniList consistency checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/snapshot-duplicate-consistency` (merged; reset to `main`)  
**Base:** `main` after PR #78  
**Merge commit:** `fac8fc81411e77be0128b933f0fb270ca4871042`  
**PR:** #79 — Reject conflicting AniList records across benchmark slices  
**Scope:** Benchmark snapshot construction only. No UI changes.

## Audit finding

The exporter intentionally gathers overlapping catalogue slices (popularity, score, ID and optional required-ID anchors). Snapshot construction deduplicated repeated AniList IDs by keeping the first record silently. If AniList metadata changed during the multi-request export, two slices could contain different facts for the same ID and the snapshot would silently mix inconsistent provider states.

## Changes

- Map every encountered provider record before deduplication.
- When an AniList ID appears again, compare the mapped source facts against the first occurrence.
- Reject the snapshot if the same ID has conflicting facts across slices rather than choosing an arbitrary winner.
- Preserve normal deduplication when repeated records agree.
- Add a regression test for a conflicting averageScore across two slices.

## Validation and merge

- GitHub Actions library tests: **288 passed, 40 suites, 0 failures**.
- Regression coverage confirms identical duplicates are deduplicated and conflicting provider facts for the same ID are rejected.
- Artwork analysis and artwork layout-selector checks passed.
- Application typecheck remains blocked by the pre-existing unrelated error at `app/anime/[id]/page.tsx:83` (ArtworkResolution union mismatch). The build was skipped after typecheck failed. This issue was not changed.
- PR #79 merged by squash as `fac8fc81411e77be0128b933f0fb270ca4871042`.
- Feature branch reset to the merge commit; comparison against `main` verified **0 ahead / 0 behind**.
- No production catalogue, ranking weights, UI or paid services changed.

## Evidence and rationale

AniList's official pagination guidance says to rely on `hasNextPage` for pagination, and its rate-limit guidance documents a temporary 30 requests/minute cap plus request-cost variation for complex queries. The exporter already uses a 2.1-second minimum delay, bounded retry/backoff and fails closed on failed exports. This change addresses a separate integrity issue: inconsistent duplicate records within a single frozen snapshot.

## Next step

Continue the backend audit with catalogue-export completeness and frozen-snapshot provenance. Then unblock the real benchmark run, prepare blinded independent human annotations, and evaluate retrieval/ranking metrics before changing ranking weights.
