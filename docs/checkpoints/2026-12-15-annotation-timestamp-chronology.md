# Annotation timestamp chronology checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/snapshot-provenance-integrity` (new work after branch reset)  
**Base:** `main` after PR #82  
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

## Validation

- GitHub Actions checks pending.
- No live AniList export or annotation run was performed.
- No ranking weights, production data, UI or paid services changed.
- The known unrelated application typecheck issue at `app/anime/[id]/page.tsx:83` remains out of scope.

## Next step

Run library tests and quality checks. Merge only after the chronology regression tests pass. Then produce the first real frozen snapshot and begin blinded annotation; benchmark quality and ranking weights must remain unevaluated until independent human labels exist.
