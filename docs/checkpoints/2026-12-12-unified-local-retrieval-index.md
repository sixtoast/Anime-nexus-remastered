# Unified local retrieval index checkpoint — 2026-12-12

## Scope boundary

Backend only. No UI routes, pages, components, styles, artwork, artwork-analysis or visual-layout files changed.

## Refactor

- `LocalAnimeIndex` now owns the shared feature posting lists as well as per-item feature summaries, lexical BM25 documents and relationship lookups.
- Added `getFeaturePostings(feature)`, schema version and index diagnostics.
- Preference retrieval now queries the shared `LocalAnimeIndex` rather than building a second in-memory feature index.
- `buildItemFeatureIndex` remains as a compatibility builder but returns the unified index; it no longer allocates a separate posting structure.
- Both preference and local index feature retrieval share the same source eligibility policy and thresholds.
- Feature observations from multiple eligible sources are aggregated once per item/feature with confidence/coverage-weighted values, maximum coverage, observation count and all source references.
- Heuristic-only sources remain excluded by default.
- Preference candidates retain the exact source refs from the shared index.

## Tests

- Shared postings are created once per item/feature.
- Multiple source observations retain their provenance without being counted as independent candidates.
- Preference retrieval accepts the same LocalAnimeIndex instance directly.
- Existing lexical, item-neighbour, graph and feature-preference tests remain.

## Deliberate limitations

- The index is still in-memory and needs a durable profile repository/loader for production.
- No external catalogue retrieval, candidate eligibility, list optimisation or ranker has been added.
- No ranking weights are selected before chronological evaluation.

## Validation

Dedicated library test workflow must pass before merge. Whole-app typecheck remains separately blocked by the known mismatch in untouched anime detail UI.
