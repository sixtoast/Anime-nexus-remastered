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

- PR #49: https://github.com/sixtoast/Anime-nexus-remustered/pull/49
- Domain/library workflow: **185 tests passed, 0 failed**, across 28 suites.
- Artwork analysis and artwork layout-selector checks passed.
- Application type-check still fails only on the pre-existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- Vercel preview is blocked by the free daily deployment cap; no UI files changed.

## Merge result

- PR #49 merged into `main` using squash commit `66174a761fbaf01f8bcc8945dedc5eb7975acbaa`.
- Feature branch `backend/benchmark-query-suite-v1` was reset to the merged main commit to avoid forward/behind drift.
