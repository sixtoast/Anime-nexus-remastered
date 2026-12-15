# Persistent production catalogue generations — 2026-12-15

## Scope

Add a PostgreSQL persistence boundary for the immutable production catalogue snapshots introduced in PR #107. This step stores generations, reads them back through full payload validation, and atomically switches the active generation. It does not crawl providers, create identities, tune ranking, expose an API route, or modify UI.

## Persistence design

- Reuse the existing `ANIME_NEXUS_DATABASE_URL` and PostgreSQL pool pattern.
- `recommendation_catalogue_generations` stores content-addressed generation metadata and the complete JSONB snapshot.
- Generation rows are insert-once: the repository exposes no update or delete operation.
- Repeated writes of the same content hash are idempotent. Existing payloads are revalidated before being returned.
- The active pointer is a singleton row with an activation version and an FK to the immutable generation.
- A separate migration creates both tables and the initial empty pointer row. It is not applied automatically by application code.

## Atomic activation and rollback

- Activation is compare-and-swap: callers provide the generation currently expected to be active and the identity revision they observed.
- The transaction locks `anime_identity_repository_state` FOR SHARE before locking the active pointer FOR UPDATE.
- Identity commits already lock the same identity state row FOR UPDATE. This lock order prevents activation against an identity revision that changes during the activation transaction.
- The target generation must match the current identity revision.
- Rollback reuses the same guarded activation operation; it cannot bypass revision checks or overwrite a concurrent pointer change.
- Generations from older identity revisions remain stored for audit, but cannot be activated against a newer identity catalogue.

## Files in this step

- `db/migrations/0002_persistent_recommendation_catalogue.sql`
- `lib/postgres-production-catalogue-repository.ts`
- `lib/postgres-production-catalogue-repository.test.ts`

## Safety boundaries

- No database migration is executed from this change.
- No production database writes or activation are attempted.
- No environment secrets are read or printed.
- No UI, route, ranking or benchmark files are changed.
- Runtime reads validate schema, source metadata, ordering, generation ID and SHA-256 before returning a snapshot.

## Validation status

Implementation and unit tests are being prepared. CI results will be recorded here before merge. The migration requires the project's approved Neon migration process before runtime persistence can be enabled.

## Additional fail-closed safeguards

- Activation now validates the complete stored snapshot payload and hash while holding a key-share lock on the target generation row; it does not trust generation metadata alone.
- Active-generation reads use one repeatable-read, read-only transaction to compare the pointer's identity revision with the current identity repository revision.
- The read result exposes `currentIdentityRevision` and `isCurrent`. A pointer left behind by a later identity commit is explicitly marked stale and must not be used to build a live recommendation index.
- The migration installs a database trigger rejecting UPDATE and DELETE on generation rows, in addition to the repository exposing no mutation methods.
- Rollback tests activate a newer generation first, then restore the prior one using the same expected-current-pointer compare-and-swap.

## CI results

- Library suite: **362/362 passed** on the latest implementation commit before this documentation-only update.
- Quality workflow: artwork analysis and all 362 tests passed.
- Application type-check reports only the existing unrelated error at `app/anime/[id]/page.tsx:83` involving `ArtworkResolution`; no errors remain in the new persistence implementation or its tests.
- Migration remains unapplied; production DB behaviour has not been exercised against Neon. The repository tests use an injected fake PostgreSQL pool.

## CI and merge outcome

- Corrected the fake PostgreSQL test pool's generic row typing and corrected the payload-tampering fixture to replace the stored JSON object rather than mutate a frozen object.
- Added active-generation freshness reporting. Reads now compare the pointer's identity revision with the current identity repository revision in one repeatable-read, read-only transaction and return `isCurrent`; callers can fail closed instead of serving stale catalogue generations after identity changes.
- Activation validates the full target snapshot payload and hash while holding the generation row lock, not merely its metadata columns.
- Added a regression test proving an active generation is marked stale when the identity revision advances.
- Final library workflow: **362/362 tests passed across 47 suites**.
- Quality workflow: artwork checks passed; application type-check failed only on the known unrelated baseline issue `app/anime/[id]/page.tsx:83` (`ArtworkResolution` not assignable to the approved artwork shape). No errors were reported in the new backend code.
- PR #108 merged successfully by squash. Merge commit: `cac11aaf80da6613400c3adddd98f1747073213c`.
- Feature branch `backend/persistent-catalogue-generations` reset to main; compare verified identical, **0 ahead / 0 behind**.
- Main after merge and branch reset: `78c468b9d16e14d16d4bb03da9c4c0f35a2e97bc`.

## Operational follow-up

The migration remains unapplied. Before runtime use, apply `db/migrations/0002_persistent_recommendation_catalogue.sql` through the approved Neon migration process, then add an explicit service-level orchestration path that builds from a consistent identity snapshot, persists, verifies, and activates with CAS. No automatic crawling, scheduler, API route, or UI integration is part of this step.
