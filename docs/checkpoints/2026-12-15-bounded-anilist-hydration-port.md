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

## Validation

Pending CI for this exact branch head. Do not merge until library tests pass and the quality workflow has no new backend TypeScript failures. The pre-existing unrelated UI type error at `app/anime/[id]/page.tsx:83` remains outside this scope.
