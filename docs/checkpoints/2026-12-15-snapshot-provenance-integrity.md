# Frozen snapshot provenance checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/snapshot-provenance-integrity`  
**Base:** `main` after PR #82  
**Scope:** Backend snapshot identity, prepared benchmark run binding and output manifest provenance only. No UI changes.

## Audit findings

- Snapshot IDs were derived from as-of date, query hash, slices and items, but omitted explicit capture time and the configured page budget. In an empty snapshot, two captures on the same date could therefore share an ID despite different capture times.
- Prepared run files stored only a snapshot path, not the exact snapshot identity used when compiling the query suite.
- The offline runner loaded the file at that path but did not compare it to an expected snapshot ID from the prepared run.
- The retrieval manifest recorded the snapshot ID but omitted the provider query fingerprint and slice-coverage metadata needed to interpret the run later.

## Changes

- Expand the snapshot fingerprint to include schema version, capture timestamp, as-of date, provider endpoint, GraphQL query SHA-256, media/adult selection policy, configured page budget, per-slice metadata and frozen item contents.
- Store `catalogueSnapshotId` in every prepared offline benchmark run file.
- Add `assertPreparedRunSnapshotIdentity`, which validates the loaded snapshot and rejects a mismatch against the prepared run's expected ID.
- Require the offline runner to perform that identity check before executing retrieval.
- Record snapshot capture time, as-of date, provider, endpoint, query hash and full selection/slice metadata in the retrieval manifest.
- Add regression tests for snapshot identity binding and for capture-time/page-budget changes even when the snapshot contains no media.
- Document the identity and provenance contract in `docs/OFFLINE_RECOMMENDATION_BENCHMARK.md`.

## Validation

- GitHub Actions checks pending.
- No live export or benchmark run was performed.
- No production catalogue, ranking weights, UI or paid services changed.
- The known unrelated application typecheck issue at `app/anime/[id]/page.tsx:83` remains out of scope.

## Next step

Run library and quality checks. Merge only after snapshot fingerprint and prepared-run binding tests pass. Then reset the branch to `main` and verify zero ahead/behind. With provider export, completeness, snapshot identity and run provenance secured, the next milestone is producing the first real frozen snapshot and beginning blinded annotation.
