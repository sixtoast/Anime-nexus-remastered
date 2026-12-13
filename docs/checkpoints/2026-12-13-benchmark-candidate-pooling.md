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

Pending CI.
