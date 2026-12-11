# Canonical user preference profile builder checkpoint — 2026-12-12

## Scope boundary

Backend only. No UI pages, routes, components, styles, artwork, artwork-analysis or visual-layout files changed.

## Added

- `lib/user-preference-profile.ts`
- `lib/user-preference-profile.test.ts`

## Behaviour

- Assemble a versioned `UserPreferenceProfile` as a deterministic projection of append-only preference evidence and validated item profiles.
- Preserve raw stable/recent/session event evidence in the profile; the same event may appear in overlapping windows.
- Exclude future-dated events from every window.
- Reuse the stable evidence aggregation for per-feature evidence coverage.
- Reuse conservative multi-interest cluster discovery for overlapping taste clusters.
- Validate the complete assembled profile before returning it.
- Profile generation requires an explicit `asOf` timestamp; no wall-clock dependence.

## Limitations

- This is an in-memory pure domain projection. It does not persist events or profiles.
- It does not infer preference from completion, passive exposure or saves.
- It does not introduce ranking weights, retrieval, AI or UI integration.
- Feature coverage from explicit feedback and clusters mined from liked-title metadata remain distinct evidence paths.

## Validation

Run the dedicated library test workflow before merge. The whole-app typecheck remains separately blocked by the known type mismatch in untouched anime detail UI.


## Merge and validation result

- Pull request #13 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/13
- Squash merge commit: `594f6076215217a88220c0d1144ec976f299530e`.
- Dedicated library workflow passed: **68 tests passed, 0 failed**, across eight suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48889631127).
- The broader quality workflow passed Python artwork-analysis and visual-layout tests, then failed at the known TypeScript mismatch in untouched `app/anime/[id]/page.tsx`; build was skipped.
- The feature branch was one commit behind main because the previous cluster checkpoint was committed after branch creation. It remained mergeable and was merged promptly. No UI files changed.
