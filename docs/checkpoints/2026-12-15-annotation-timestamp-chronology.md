# Annotation timestamp chronology checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/snapshot-provenance-integrity` (merged; reset to `main`)  
**Base:** `main` after PR #82  
**PR:** #85 — Enforce chronological benchmark annotation provenance  
**Merge commit:** `454a8955357ae765b3818aee8d65bed3d7d4d3e9`  
**Scope:** Backend benchmark annotation validation only. No UI changes.

## Existing provenance contract verified

- Snapshot identity fingerprints the capture timestamp, as-of date, provider endpoint, GraphQL query SHA-256, selection policy, page budget, slice pagination metadata and frozen item contents.
- Snapshot validation recomputes the query hash and snapshot ID.
- Prepared run files bind the expected snapshot ID, and execution validates the loaded snapshot before retrieval.
- Retrieval manifests repeat the capture timestamp, as-of date, provider endpoint, query hash and slice metadata.
- Reviewer packets and annotation templates carry the snapshot ID; annotation validation revalidates the supplied snapshot and checks that ID.

## Audit finding

The annotation validator checked that timestamps were canonical but did not enforce the causal order between snapshot capture, annotation-set creation and reviewer decisions. This allowed internally contradictory provenance timestamps.

## Changes

- Require annotation-set `createdAt` to be at or after the frozen snapshot's `capturedAt`.
- Require each reviewer `reviewedAt` timestamp to be at or after annotation-set creation.
- Require each adjudication timestamp to be at or after annotation-set creation, in addition to the existing rule that adjudication follows both initial ratings.
- Add regression tests for annotation creation before snapshot capture, reviewer ratings before annotation creation, and adjudication before annotation creation.
- Document how the snapshot ID transitively binds the query fingerprint into annotation provenance. Manifest metadata remains audit evidence, not a substitute for validating the snapshot itself.

## Validation and merge

- Corrected-head GitHub Actions library suite: **302 passed, 41 suites, 0 failures**.
- Artwork analysis and artwork layout-selector checks passed.
- Application typecheck still fails only at the pre-existing unrelated `app/anime/[id]/page.tsx:83` ArtworkResolution mismatch; build skipped after typecheck failed. No UI files were changed.
- PR #85 merged by squash as `454a8955357ae765b3818aee8d65bed3d7d4d3e9`.
- Feature branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
- No live AniList export or annotation run was performed.
- No ranking weights, production data or paid services changed.

## Next step

The exporter, response parser, snapshot completeness, snapshot identity, prepared-run binding, manifest provenance and annotation chronology are now guarded. The next milestone is to run the first real frozen snapshot, verify the manifest and reviewer packets, and begin blinded independent annotation. Do not tune ranking weights until the adjudicated labels and evaluation metrics exist.
