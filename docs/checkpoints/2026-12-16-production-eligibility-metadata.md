# Production eligibility metadata adapter and freshness — 2026-12-16

## Objective

Connect the live AniList catalogue boundary to the existing hard-eligibility pipeline without fabricating language, dub, content-warning or streaming availability facts. Prevent immutable catalogue metadata from being treated as fresh indefinitely.

## Findings from the current implementation

- `recommendation-service.ts` already composes retrieval, eligibility, preference matching, injected scoring, list optimisation and explanations, but it requires callers to provide an eligibility metadata map.
- `eligibility-metadata.ts` validates source provenance and a caller-provided `freshness` label, but it does not compare `retrievedAt` with request time. A record marked `current` can therefore remain trusted indefinitely.
- `AnimeDetailRecord` currently provides trustworthy provider fields for format, episode count, episode duration and release year.
- AniList's current adapter does not provide audio language, English dub status, verified region/provider availability, or a reliable controlled content-warning taxonomy. Those fields must remain `null`/unknown.
- Existing eligibility evaluation already derives total runtime from episode count × episode duration when both are known, so no duplicate derived fact is required.

## Planned implementation

1. Add a production adapter that maps only supported, non-null AniList fields into `SourceAttributedEligibilityRecord` values tied to a supplied catalogue generation ID.
2. Validate provider enum/number/date values before mapping; reject malformed non-null values rather than silently coercing them.
3. Skip adult/unknown-adult records and unresolved identities consistently with the production catalogue snapshot policy.
4. Preserve exact source fields, source refs, observation and retrieval timestamps.
5. Add an explicit versioned field-specific maximum-age policy to eligibility hydration. A fact marked current is downgraded to unknown/stale once its retrieval age exceeds the configured maximum.
6. Thread the policy through retrieval+eligibility and the single recommendation service. No implicit freshness defaults: production callers must choose and version a policy.
7. Add tests for known-field mapping, unknown-field preservation, adult/unresolved exclusions, malformed provider values, freshness expiry, invalid policy, and end-to-end no-scoring when required facts have expired.
8. Update architecture/adapter documentation and this checkpoint with exact CI outcomes.

## Safety boundaries

- No UI changes.
- No DB migration, Neon write, production generation activation or ingestion scheduling.
- No ranking weights, score calibration or benchmark labels changed.
- No inference of English dub, language, content warnings or streaming availability from titles, tags, genres or assumptions.
- Keep all behaviour deterministic and $0.

## Acceptance criteria

- Unknown provider fields remain unknown.
- Stale eligibility facts cannot pass hard constraints.
- Current facts require explicit source provenance and a caller-supplied freshness policy.
- All existing library tests pass; quality workflow has no new backend TypeScript failures beyond the known unrelated UI baseline issue.
- Branch is merged only after exact-head CI inspection, then reset to `main` and verified 0 ahead / 0 behind.


## Implementation completed on the feature branch

- Added `lib/production-eligibility-metadata.ts`: maps only AniList format, episodes, episode duration and release year into source-attributed eligibility records linked to the supplied catalogue generation ID.
- It derives release year from `seasonYear`, falling back to the year component of `startDate` only when needed. Total runtime remains derived by the existing evaluator from episode count × duration.
- Adult/unknown-adult and unresolved-identity records are excluded; duplicate provider IDs and canonical identity collisions fail closed.
- Invalid non-null provider format, episode count, duration, date and timestamp values are rejected.
- Audio language, dub status, content-warning tags and availability remain null and have no provenance. General AniList themes/genres are not treated as content warnings.
- Added `EligibilityMetadataFreshnessPolicy`, requiring a versioned positive max age for every eligibility field. Hydration now downgrades old retrieval evidence to stale/unknown using the request timestamp.
- Threaded the policy through `retrieveAndFilterRecommendationCandidates` and `recommendAnime`; there is no implicit freshness default.
- Added tests for the provider adapter, unknown-field handling, adult/identity exclusions, malformed values, policy validation, field-specific expiry and no-scoring when hard-constraint evidence expires.
- Updated `docs/ANIME_CATALOGUE_ADAPTER.md` with the source and freshness contract.

## Final validation and merge

- PR #115 merged by squash into `main` as `477318a2e432414662c8bc39c5bec9a8db486fc5`.
- Exact PR head `e5e2388073e4597e120a27100d22fbf7855a4776`: Domain/library workflow run `49659915939` passed; all 405 tests passed. Quality workflow run `49659915883`: artwork analysis and layout selector passed; type-check failed only at the known unrelated UI baseline `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing); no new backend TypeScript errors. Build skipped due to that baseline type-check failure.
- Feature branch reset to `main`, verified 0 ahead / 0 behind. Current main head after checkpoint cleanup: `0fd68664eec1374e57158a9581a5aa84e9700377`.
- No production DB migration/write, catalogue activation, scheduled ingestion or UI changes occurred.


## First CI feedback and integration fixes

- The first quality run exposed that the offline benchmark runner and impression tests also call the unified recommendation service. Both now supply an explicit versioned freshness policy; the offline benchmark input contract requires it whenever the injected recommendation service is enabled.
- Corrected two date-validation test expectations to match the adapter's explicit error.
- The next exact-head run must confirm all affected callers and test suites pass.


## Validation result (code head `f365b23cb98e0aa4ac7b336feabf009a43b6cc10`)

- Domain/library tests: **404/404 passed**, 0 failed (run `49659333022`).
- Quality workflow: artwork analysis and artwork layout selector passed.
- Type-check failed only on the existing unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing). No new backend TypeScript errors were reported. Application build was skipped because type-check failed (run `49659333163`).
- The only commit after the tested code head is a documentation-only checkpoint update; no source or test files changed after `f365b23...`.
- PR #115 remains draft and unmerged pending final exact-head confirmation and review of the integration boundary.


## Final provenance hardening

- Added a chronology invariant to generic eligibility hydration: an observed fact cannot post-date the retrieval that recorded it.
- Added a regression test where both timestamps are otherwise valid and within the snapshot, but observation occurs after retrieval.
- This is a source change after the earlier 404/404 run; rerun CI on the new head before merge.

- Post-hardening validation is pending on the latest branch head; the previous 404/404 result predates the chronology invariant.


## Final post-hardening validation (code head `45e3846831629b993c590959f3373d54625330b2`)

- Domain/library tests: **405/405 passed**, 0 failed (run `49659696204`).
- Quality workflow: artwork analysis and layout selector passed. Type-check failed only on the existing unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing); no new backend TypeScript errors were reported. Build was skipped because type-check failed (run `49659696201`).
- The only commit after this tested code head is a documentation-only checkpoint note; the implementation and tests are unchanged.
- PR #115 merged into `main` as `477318a2e432414662c8bc39c5bec9a8db486fc5`. No production DB migration/write or catalogue activation has occurred.


## Merge and branch cleanup

- PR #115 merged by squash into `main` as `477318a2e432414662c8bc39c5bec9a8db486fc5`.
- The merge was performed only after the latest library suite passed 405/405 and quality logs confirmed no new backend TypeScript errors beyond the existing UI baseline failure.
- Reset `backend/production-eligibility-metadata` to `main` and verified the branch compares identical (0 ahead / 0 behind).


## Authoritative merge record and cleanup verification

- GitHub PR API confirms PR #115 was merged at `2026-12-15T22:09:58Z`; merge commit: `477318a2e432414662c8bc39c5bec9a8db486fc5`.
- Exact PR head `e5e2388073e4597e120a27100d22fbf7855a4776` passed Domain and library tests in run `49659915939` (workflow success; PR validation reports 405/405).
- Quality run `49659915883` failed only at the existing UI type error `app/anime/[id]/page.tsx:83`, TS2322 assigning the discriminated union `ArtworkResolution` without narrowing. The artwork analysis and layout selector steps passed; build was skipped after type-check. No new backend TypeScript errors appeared in the log.
- Reset `backend/production-eligibility-metadata` to current `main` using an expected-head lease. Final compare is **identical: 0 ahead / 0 behind**.
- Current `main` head after the checkpoint cleanup commit: `fd1300cec5403da011794d4df6e20c3d885cea04`.
- No UI changes, production DB migration/write, identity backfill, catalogue activation or scheduled ingestion occurred.
