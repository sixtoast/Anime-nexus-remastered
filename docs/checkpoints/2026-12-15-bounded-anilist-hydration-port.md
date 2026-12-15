# Bounded AniList batch hydration port — 2026-12-15

## Why this is a separate port

The original PR #112 was based on the parent of merged PR #111 and modified the same `lib/anime-catalogue.ts` adapter. It was not safe to merge as-is. This branch starts from current `main` and keeps PR #111's validated paginated production source intact.

## Implementation

- Added `lib/anime-catalogue-batch.ts` as a separate bounded batch-hydration adapter.
- Reuses the canonical `mapAniListMediaRecord` mapper and `AniListMedia` type exported by the current adapter.
- Accepts 1–500 unique positive IDs, queries ANIME only, and chunks requests to at most 50 IDs.
- Validates nested provider payloads, rejects GraphQL partial errors, unexpected/duplicate IDs and pagination continuation.
- Restores requested ID order and reports missing IDs without returning partial success.
- Retries transient 408/425/429/5xx responses up to five attempts and honours Retry-After / X-RateLimit-Reset, bounded to 120 seconds.
- Keeps provider calls sequential with a default 2.1-second inter-batch delay.
- Widened AniList tag category/rank/safety metadata to nullable values and updated production feature extraction to fail closed when rank or safety flags are unknown.
- Added isolated tests in `lib/anime-catalogue-batch.test.ts` and documented the adapter contract.

## Boundaries

No UI, API route, catalogue discovery policy, scheduled job, Neon write, production migration, snapshot persistence, generation activation, scoring-weight change or paid service was added. The batch adapter only hydrates caller-supplied IDs.

## Validation history

- Initial CI exposed a syntax error in the new batch validator; corrected by rewriting the nested validation as explicit loops.
- Follow-up CI exposed duplicate validator helper declarations; removed the duplicated definitions.
- The next test run exposed nullable Studio connection entries reaching the shared mapper. The production mapper now safely skips null studio/relation/recommendation connection entries, and the batch tests exercise those cases.
- The following run exposed a malformed nullable relation-edge type annotation; corrected the union placement and reran both workflows.
- Added a production ItemProfile regression test proving that unknown tag rank or safety flags do not create feature or tag evidence.
- Added malformed JSON coverage proving that a non-JSON 200 response is rejected immediately as `invalid-response`, not retried as a transient provider error.

## Validation result (code head `795680daf2275b76b04ccd780b2a230e42ab6c39`)

- Domain/library tests: **393/393 passed**.
- Quality workflow: Python artwork analysis and artwork layout selector passed.
- Type-check failed only on the already-known, unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` assignability). No new backend TypeScript errors were reported. The build step was skipped because type-check failed.
- Vercel preview deployment is separately rate-limited by the free daily deployment cap; this is not a code test result.

The superseded PR #112 is closed and its branch has been reset to `main` (0 ahead / 0 behind). PR #114 has merged into `main` as `564ef15a7402b47fc02d37bf5e95f5baf7f8346a`; post-merge validation is recorded below. No production database changes or activation have occurred.


## Final merged validation (merge commit `564ef15a7402b47fc02d37bf5e95f5baf7f8346a`)

- PR #114 merged into `main` on 2026-12-15.
- Post-merge Domain and library tests: **393/393 passed**, 0 failed (run `49658072518`).
- Post-merge quality checks: artwork analysis and layout selector passed. Type-check failed only on the existing unrelated UI error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` not narrowed to approved result). No new backend TypeScript errors were reported. Application build was skipped because type-check failed (run `49658072573`).
- The merge commit is the current `main` head. The feature branch compares identical to `main` (0 ahead / 0 behind).
- PR #112 is closed as superseded; its old branch was reset to current `main` (0 ahead / 0 behind).
- No production DB migration, identity backfill, catalogue persistence write or generation activation occurred.
