# Profile invariants checkpoint — 2026-12-12

## Scope boundary

Backend recommendation domain only. Do not modify UI pages, routes, components, styles, artwork, artwork-analysis or layout logic.

## Added validation

- `validateItemProfile` validates the canonical Nexus ID, schema version, timestamps and source provenance.
- Feature observations are revalidated against the controlled taxonomy, confidence/coverage bounds and scaled value bounds.
- Duplicate feature observations and duplicate relationship evidence are rejected.
- Relationship targets must be valid canonical IDs; self-relationships are rejected.
- `validateUserPreferenceProfile` validates evidence semantics, schema/timestamps, cluster IDs/features/strength/confidence/counts, and per-feature coverage.
- Overlapping stable/recent/session snapshots may contain the same event, but duplicates within a single snapshot are rejected.
- Preference evidence is re-derived from its source event and inconsistent evidence classes/directions are rejected.

## Aggregation edge-case correction

- Rating threshold policy now rejects a positive threshold of 1.0. This avoids division by zero when computing evidence magnitude at the upper edge of the rating scale.
- Added regression coverage for the degenerate threshold.

## Validation

Dedicated library workflow must pass before merge. No UI files are in scope. Whole-app typecheck is still separately blocked by the pre-existing error in the untouched anime detail UI.

## Next

Do not create taste clusters by blindly merging connected components. Preserve overlapping interests, require repeated co-occurrence evidence, expose support and confidence, and abstain when evidence is sparse. Keep cluster extraction deterministic and separately testable.


## Merge and validation result

- Pull request #11 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/11
- Squash merge commit: `14e1ab80bde7eda825d7788caac7649a90c8f122`.
- Dedicated library workflow passed: **56 tests passed, 0 failed**, across six suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48888481304).
- The quality workflow passed artwork-analysis and visual-layout tests, then failed at the already documented TypeScript error in unchanged `app/anime/[id]/page.tsx` (ArtworkResolution type mismatch). No UI files changed.
- The feature branch was one commit behind main due a concurrent main update, but GitHub confirmed it was mergeable; the PR was merged and is no longer outstanding.
