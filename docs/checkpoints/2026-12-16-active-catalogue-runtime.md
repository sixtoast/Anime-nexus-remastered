# Active production catalogue read runtime — 2026-12-16

## Objective

Provide a safe read-side runtime that loads the active, current schema-v3 catalogue generation and assembles the exact in-memory objects required by the pure recommendation service:
- LocalAnimeIndex;
- ItemProfile map keyed by canonical ID;
- eligibility metadata map bound to the exact catalogue generation ID;
- active-generation and identity-revision diagnostics.

Do not add an HTTP route or user-visible endpoint yet. The project has no production-calibrated scorer, and the recommendation service deliberately requires injected scoring/list/explanation policies. Exposing a route before those contracts are reviewed would risk presenting an uncalibrated score as a production recommendation.

## Planned implementation

1. Add `readActiveGenerationSnapshot()` to the PostgreSQL catalogue repository. Read identity revision, active pointer and the referenced immutable generation payload inside one repeatable-read, read-only transaction.
2. Return explicit `empty`, `stale` and `ready` statuses. A stale identity revision must never return a usable runtime. A dangling active pointer or snapshot/pointer revision mismatch must fail closed.
3. Add a pure/runtime assembly function that takes the repository read result and creates:
   - `LocalAnimeIndex` from the validated snapshot;
   - `itemProfilesById`;
   - `eligibilityMetadataById` by attaching the snapshot generation ID after hash validation;
   - `catalogueSnapshotId` and active-generation diagnostics.
4. Keep the scorer injected and do not invent ranking weights. This runtime stops at a validated read model and is not a recommendation API.
5. Add fake-pool tests for empty active pointer, current active generation, stale identity revision, dangling pointer, mismatched generation revision and exact eligibility snapshot binding.
6. Update documentation and this checkpoint.

## Safety boundaries

- No UI or API route.
- No DB migration application, DB writes, catalogue activation, identity backfill or scheduled ingestion.
- No ranking/scoring defaults or calibration claims.
- No paid APIs or model inference.
- All data must originate from a validated immutable schema-v3 generation.

## Acceptance criteria

- Pointer, identity revision and payload are read in one repeatable-read transaction.
- No stale or empty generation can produce a usable index/runtime.
- Every ItemProfile and eligibility metadata record is keyed by the same canonical identity and generation.
- Library tests pass; quality has no new backend TS errors beyond the known unrelated UI baseline.
- Merge only after exact-head CI; reset branch and verify 0 ahead / 0 behind.


## Implementation progress

- Added `readActiveGenerationSnapshot()` to `PostgresProductionCatalogueRepository`. It reads identity revision, active pointer and referenced payload inside one repeatable-read, read-only transaction.
- It returns `empty`, `stale` or `ready`; stale generations are returned without reading/building a usable payload. Dangling pointers and pointer/payload revision mismatches throw.
- Added `loadActiveProductionRecommendationRuntime()`, which builds a validated LocalAnimeIndex, canonical ItemProfile map and eligibility metadata map bound to the exact generation ID.
- Runtime assembly rechecks active pointer/snapshot generation and identity revision agreement and verifies all three index/map counts match profile_count.
- Added repository tests for same-transaction reads, empty/stale states and dangling active pointers; added runtime tests for exact generation binding and fail-closed states.
- Updated `docs/ANIME_CATALOGUE_ADAPTER.md`.
- No API route, scoring default, DB write, migration application or catalogue activation has been added.
- Pending exact-head CI.


## Pull request

- Draft PR #121: https://github.com/sixtoast/Anime-nexus-remustered/pull/121
- Exact-head CI is pending. No production operation has been performed.


## First CI feedback

- The initial test run found one test-only query-scope assertion bug: the stale-pointer test inspected queries from earlier setup operations instead of only the read transaction. The assertion now scopes to the current transaction. Implementation behaviour was correct; the stale read returned before fetching the generation payload.
- Exact-head rerun is required before merge.


## Final validation (source/test head `02f29cff13393369ff3a71772ec00ea6de294ff1`)

- Domain/library tests: **422/422 passed**, 0 failed (run `49662235582`).
- Quality workflow: local artwork analysis and artwork layout selector passed. Type-check failed only on the known unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing); no new backend TypeScript errors were reported. Build was skipped after the existing UI type-check failure (run `49662235644`).
- The source/test code is unchanged after the tested head; subsequent changes are checkpoint documentation only.
- No migration application, database writes, catalogue activation or API route.
