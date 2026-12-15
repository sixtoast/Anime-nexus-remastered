# Cross-slice AniList consistency checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/snapshot-duplicate-consistency`  
**Base:** latest `main` after PR #78  
**Scope:** Benchmark snapshot construction only. No UI changes.

## Audit finding

The exporter intentionally gathers overlapping catalogue slices (popularity, score, ID and optional required-ID anchors). Snapshot construction deduplicated repeated AniList IDs by keeping the first record silently. If AniList metadata changed during the multi-request export, two slices could contain different facts for the same ID and the snapshot would silently mix inconsistent provider states.

## Changes

- Map every encountered provider record before deduplication.
- When an AniList ID appears again, compare the mapped source facts against the first occurrence.
- Reject the snapshot if the same ID has conflicting facts across slices rather than choosing an arbitrary winner.
- Preserve normal deduplication when repeated records agree.
- Add a regression test for a conflicting averageScore across two slices.

## Validation

- Implementation and regression test committed to the feature branch.
- GitHub Actions validation pending.
- Existing application typecheck issue at `app/anime/[id]/page.tsx:83` remains out of scope.
- No production catalogue, ranking weights, UI or paid services changed.

## Evidence and rationale

AniList's official pagination guidance says to rely on `hasNextPage` for pagination, and its rate-limit guidance documents a temporary 30 requests/minute cap plus request-cost variation for complex queries. The exporter already uses a 2.1-second minimum delay, bounded retry/backoff and fails closed on failed exports. This change addresses a separate integrity issue: inconsistent duplicate records within a single frozen snapshot.

## Next step

Run the library tests and quality checks. Merge only after the new test passes, then reset the branch to `main` and verify zero ahead/behind. Continue with catalogue-export completeness and human benchmark readiness.
