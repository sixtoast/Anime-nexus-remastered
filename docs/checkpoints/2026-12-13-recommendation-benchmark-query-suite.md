# Recommendation benchmark query suite v1 checkpoint — 2026-12-13

## Scope

Create a balanced, reproducible query suite covering all seven recommendation tasks and make it easy to compile against a frozen AniList snapshot.

## Added

- `data/benchmarks/query-suites/anime-nexus-v1.json`: 14 authored queries, two per task.
- `lib/offline-benchmark-query-suite.ts`: deterministic suite compiler.
- `lib/offline-benchmark-query-suite.test.ts`: compiler and integration tests.
- `scripts/prepare-offline-benchmark-run.ts`: snapshot-aware preparation CLI.
- `docs/RECOMMENDATION_BENCHMARK_QUERY_SUITE.md`: coverage, anchors, workflow and human evaluation.
- `benchmark:run:prepare` package command.

## Behaviour

- Suite fixtures use AniList provider IDs for anchors and preference evidence.
- The compiler resolves all references against the exact frozen snapshot and emits canonical benchmark IDs.
- Snapshot as-of date and capture time are injected automatically.
- Preference evidence uses ageDays relative to snapshot capture.
- Editorial controls can use provider IDs or canonical benchmark IDs.
- Generated prepared run files are private and git-ignored.
- Added conservative mood mappings for Tragedy, Iyashikei and Rehabilitation.

## Safety/evaluation boundaries

All preference events in the suite are synthetic. No live user history is read. The suite is not a relevance label set; human reviewers must independently score blinded pools.

## Validation

Pending CI.
