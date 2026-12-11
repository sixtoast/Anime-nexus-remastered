# Preference evidence aggregation checkpoint — 2026-12-12

## Scope boundary

Backend recommendation domain and tests only. No UI pages, routes, components, styles, artwork, artwork analysis or layout logic changed.

## Added

- `lib/recommendation-preferences.ts`
- `lib/recommendation-preferences.test.ts`

## Behaviour

- Aggregates preference evidence into stable, recent and session horizons using an explicit `asOf` timestamp. Results are deterministic and independent of wall-clock time.
- Stable evidence uses a configurable 180-day half-life; recent evidence uses a configurable 30-day window and 7-day half-life; session evidence uses a configurable 6-hour window without decay.
- These are transparent provisional aggregation defaults, not learned ranking weights. They must be evaluated against chronological data before production tuning.
- Explicit likes/dislikes and reason-coded negative evidence can influence a feature only when a feature is explicitly attached.
- Completion, progress, starts, saves, impressions, opens, unexplained drops and temporary suppression do not become positive/negative taste signals.
- Explicit ratings are mapped to positive/negative only through configurable thresholds (default 0.7 / 0.3 of their declared scale). Ratings between thresholds remain directionally unknown.
- Confidence scales the contribution as evidence quality, and output labels it as mean evidence confidence, not a calibrated probability.
- Contradictory positive/negative support remains visible. The signed balance is retained alongside both support totals.
- Duplicate source event IDs are rejected to protect idempotent aggregation. Future-dated events are excluded.
- Aggregation preserves evidence counts and distinct-item counts; it does not silently erase old evidence.

## Deliberate limitations

- No taste-cluster discovery yet; a single aggregate must not flatten multiple interests into one preference vector.
- No item-level outcome inference from completion.
- No learned weights, ranking, candidate retrieval, embeddings, AI, database or UI integration.
- No arbitrary inferred feature mapping from free-text reason codes. A reason contributes to a feature only when the event explicitly carries that feature.

## Validation

The repository's `npm run test:visual` script discovers `lib/*.test.ts`; the new regression suite is placed in that supported test location. Dedicated GitHub Actions library test workflow must pass before merge. Whole-app typecheck remains separately blocked by the previously documented error in the untouched anime detail UI.


## Merge and validation result

- Implementation and test files are present on `main` in commits `a3a76caac91a8068d47bee92c30eaa23c26d1ab3` and `22813dad075c6701c1bc607e2f46d1e9c4b27f10`.
- The dedicated checkpoint was merged through PR #10: https://github.com/sixtoast/Anime-nexus-remustered/pull/10
- Checkpoint merge commit: `778e5db5ab5af1a485d81f9d780da470362edc61`.
- Dedicated library workflow passed: **54 tests passed, 0 failed**, across five suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48887870636).
- The broader quality workflow passed artwork-analysis and layout-selector tests, then failed at application typecheck; build was skipped. This is the already documented type error in untouched anime detail UI. No UI files were modified.
- Process note: the implementation/test commits reached `main` directly rather than through the intended feature PR. The checkpoint was merged separately through PR #10. Future work must use a short-lived branch and verify its compare status before opening/merging a PR.
- PR #9 was closed as its branch fell behind main; PR #10 carried the checkpoint only and was merged with zero commits behind main.
