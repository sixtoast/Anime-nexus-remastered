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
