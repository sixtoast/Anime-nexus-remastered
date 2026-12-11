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
