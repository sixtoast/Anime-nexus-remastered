# Offline recommendation benchmark runner checkpoint — 2026-12-13

## Scope

Deterministic local benchmark execution from a frozen AniList snapshot. Backend only; no live API calls, paid inference, UI changes or production user data.

## Added

- `lib/offline-recommendation-benchmark.ts`: pure in-memory runner.
- `lib/offline-recommendation-benchmark.test.ts`: deterministic retrieval and validation tests.
- `scripts/run-offline-recommendation-benchmark.ts`: local CLI.
- `docs/OFFLINE_RECOMMENDATION_BENCHMARK.md`: input contract, temporal safeguards and output layout.
- `benchmark:run:offline` package script.

## Behaviour

- Builds benchmark-only ItemProfiles and one LocalAnimeIndex from the frozen snapshot.
- Executes authored RecommendationRequest fixtures and validates task, anchors, snapshot date and request-time boundaries.
- Optionally accepts paired preference/aggregate fixtures.
- Selects popularity baseline controls separately from popularity metadata; popularity is not used in ItemProfile features.
- Uses deterministic per-query random controls.
- Prepares blind reviewer packets and annotation templates with the existing packet adapter.
- Writes private retrieval results and provenance separately from reviewer-facing packets.
- Uses restrictive file permissions and exclusive writes; generated outputs are git-ignored.

## Validation

Pending CI. Tests cover deterministic output, baseline selection, anchor exclusion, task/date/anchor mismatch and preference input pairing.
