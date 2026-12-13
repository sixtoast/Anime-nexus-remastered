# Blinded benchmark candidate pooling checkpoint — 2026-12-13

## Scope

Backend benchmark tooling only. No UI changes and no live provider requests.

## Added

- `lib/recommendation-benchmark-pooling.ts`
- `lib/recommendation-benchmark-pooling.test.ts`
- `docs/RECOMMENDATION_BENCHMARK_POOLING.md`

## Contract

- Union candidates from all supplied retrieval channels, baseline-popular and editorial-control sources.
- Keep channel provenance in a separate sidecar, never in the reviewer-facing pool.
- Add deterministic random catalogue controls from items not already pooled.
- Deterministically shuffle the reviewer-facing order using an explicit seed.
- Reject duplicates within a source, out-of-snapshot IDs and control oversampling.
- Never silently truncate a candidate pool.

## Validation

## Validation result

- PR #36: https://github.com/sixtoast/Anime-nexus-remustered/pull/36
- Dedicated domain/library workflow: **147 tests passed, 0 failed**, across twenty suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the pre-existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No UI files changed and no live provider requests were made.


## Local CLI preparation

Added `scripts/prepare-recommendation-benchmark-pool.ts` and `benchmark:pool:prepare`. It reads a local input JSON and a frozen snapshot from the ignored catalogue-snapshot directory, then writes a reviewer-safe packet, empty annotation template and a separate private provenance sidecar. Generated nested JSON output is ignored by Git.


## Review packet CLI validation result

- PR #38: https://github.com/sixtoast/Anime-nexus-remustered/pull/38
- Dedicated domain/library workflow: **152 tests passed, 0 failed**, across twenty-two suites. This includes an end-to-end CLI smoke test that creates a temporary frozen snapshot and verifies the reviewer packet, annotation template and private provenance sidecar.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the pre-existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No live provider requests were made and no UI files changed.
