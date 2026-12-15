# Frozen snapshot provenance checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/snapshot-provenance-integrity` (merged; reset to `main`)  
**Base:** `main` after PR #82  
**PR:** #83 — Bind benchmark runs to complete frozen snapshot provenance  
**Merge commit:** `742ce9fb2746d6a7b41e83a8669895afaf45c620`  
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

**Compatibility note:** Existing snapshot files and prepared run files created before this fingerprint/identity change must be regenerated. Do not manually edit their IDs to make them pass validation.

## Validation and merge

- Corrected-head GitHub Actions library suite: **302 passed, 41 suites, 0 failures**.
- Artwork analysis and artwork layout-selector checks passed.
- Application typecheck still fails only at the pre-existing unrelated `app/anime/[id]/page.tsx:83` ArtworkResolution mismatch; build skipped after typecheck failed. No UI files were changed.
- PR #83 merged by squash as `742ce9fb2746d6a7b41e83a8669895afaf45c620`.
- Feature branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
- No live export or benchmark run was performed.
- No production catalogue, ranking weights or paid services changed.

## Next step

With provider response validation, export completeness, snapshot identity and run provenance secured, the next milestone is producing the first real frozen snapshot and beginning blinded annotation. The benchmark workflow still requires a manual GitHub Actions dispatch; use the configured default of 10 pages per slice unless a deliberate coverage change is documented.
