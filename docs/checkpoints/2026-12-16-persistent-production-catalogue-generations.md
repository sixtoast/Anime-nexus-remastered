# Persistent production catalogue generations — 2026-12-16

## Checkpoint status

- PR #107 (immutable production catalogue snapshots) is merged into `main`.
- The corrective duplicate-canonical-assignment fixture is included.
- Domain/library tests passed on the PR merge candidate.
- The visual test suite passed: 352 tests, 0 failures.
- Quality workflow still fails only at the existing application type error in `app/anime/[id]/page.tsx:83` (ArtworkResolution unavailable/approved union not narrowed). The build step is consequently skipped.
- Vercel preview deployment was blocked by the free-plan daily deployment limit; this is not a catalogue code failure.
- The old feature branch is 0 commits ahead and 38 behind `main`; do not continue development on it.
- New clean branch created from `main`: `backend/persistent-production-catalogue-generations`.

## Existing contracts inspected

- `lib/production-catalogue-snapshot.ts`: immutable, content-addressed generation builder and validator; generation is bound to identity revision and includes coverage and eligibility metadata.
- `lib/anime-identity-repository.ts`: repository contract exposes a monotonically increasing revision and consistent resolved-identity reads.
- `lib/postgres-anime-identity-repository.ts`: PostgreSQL adapter uses the existing `anime_identity_repository_state` singleton revision row and repeatable-read transactions for reads; write transactions serialise on the revision row.
- `lib/recommendation-storage-capabilities.ts`: browser storage diagnostics only; it is not suitable as authoritative production catalogue persistence.
- `pg` is already a runtime dependency. The identity adapter uses `ANIME_NEXUS_DATABASE_URL`, a small connection pool, TLS certificate verification, and injectable Pool for tests.

## Design decision

Implement a separate provider-neutral production catalogue persistence contract and PostgreSQL adapter. Do not overload browser storage or the identity repository.

### Tables / invariants

1. Immutable generation table keyed by `generation_id`, storing schema version, identity revision, source metadata, profile count, coverage, canonical JSON payload, content SHA-256, and creation timestamp.
2. A singleton active-generation row storing the active generation ID, the identity revision at activation, a monotonically increasing pointer revision, and activation timestamp.
3. Generation inserts are idempotent only when the same generation ID already contains byte-for-byte equivalent canonical payload and metadata. A conflicting payload under an existing ID is a hard integrity error.
4. Generation rows are append-only: no update/delete API in the repository contract.
5. Activation runs in one PostgreSQL transaction, locks the singleton pointer row, checks the caller's expected pointer revision/current generation, verifies the stored generation and its hash, then reads/locks the identity repository revision row and requires it to equal the generation's identity revision before updating the pointer.
6. Compare-and-swap conflicts return typed errors; no last-write-wins behaviour.
7. Rollback is a normal activation of a previously stored and revalidated generation, still requiring its identity revision to match the current identity repository revision. Never bypass identity revision checks during rollback.
8. Readers resolve the active pointer and generation in one consistent read transaction and revalidate the payload before exposing it to LocalAnimeIndex.

### Implementation sequence

1. Add repository interfaces, typed conflict/integrity errors, and canonical payload serialisation helpers.
2. Add a PostgreSQL adapter with injected Pool support and transaction-safe SQL.
3. Add schema migration(s) for immutable generations and the singleton active pointer. Reuse the existing identity revision table; do not create a second source of truth.
4. Add unit tests using a deterministic fake Pool for immutability, idempotency, stale pointer revision, identity revision drift, concurrent activation, missing generation, corrupted hash, and rollback.
5. Add integration-test guidance for a disposable PostgreSQL database; do not require paid hosted infrastructure for CI.
6. Add a dated checkpoint and PR. Do not modify UI, ranking weights, crawler, or recommendation route in this phase.

## Open questions to settle from repository schema before coding

- Confirm exact existing identity table constraints and migration conventions.
- Confirm whether migrations are plain SQL under `db/`, `migrations/`, or another existing directory.
- Confirm whether the generation payload should be stored as JSONB plus canonical text/hash, or canonical JSON text only. Prefer retaining canonical JSON text as the hash source and JSONB only if queryability is needed.
- Confirm current deployment environment variable conventions and pool lifecycle before wiring runtime construction.

## Acceptance criteria

- A generation cannot be mutated after insertion.
- Re-inserting an identical generation is safe; same ID with different content fails.
- Two activations using the same expected pointer revision cannot both win.
- A generation cannot activate if identity revision has changed since snapshot creation.
- Rollback cannot activate a generation against a different identity revision.
- Readers never observe a pointer to a missing or invalid generation.
- All tests run without paid services, external APIs, or production database credentials.
- Feature branch is merged and returned to zero ahead/behind after PR completion.


## Audit correction — existing implementation discovered on current main

The first pass incorrectly treated persistence as not yet implemented. A broader current-main inspection found that the work was already completed and merged in PR #108. Do not create a second repository, migration, pointer table, or activation service.

Existing implementation:
- `db/migrations/0002_persistent_recommendation_catalogue.sql` creates immutable generation storage, a singleton active pointer, FK protection, payload metadata checks and an UPDATE/DELETE rejection trigger.
- `db/migrations/0003_catalogue_coverage_manifest.sql` upgrades the persisted snapshot schema to v2.
- `db/migrations/0004_catalogue_eligibility_metadata.sql` upgrades it to schema v3 and requires eligibility metadata to align with profile_count.
- `lib/postgres-production-catalogue-repository.ts` implements persistence, read-time full snapshot/hash validation, repeatable-read active snapshot reads, identity-revision locking, active-pointer compare-and-swap and guarded rollback.
- `lib/production-catalogue-orchestration.ts` implements build → persist → read current pointer → activate.
- `lib/production-catalogue-runtime.ts` builds the recommendation runtime structures from one validated generation.
- `lib/postgres-production-catalogue-repository.test.ts` covers idempotency, tampering, revision conflicts, CAS, stale state, rollback and missing generations.

PR #108 was merged as `cac11aaf80da6613400c3adddd98f1747073213c`. Its domain/library workflow passed. Its quality workflow failed at the known unrelated `app/anime/[id]/page.tsx:83` ArtworkResolution type-check issue; the build was skipped. Later main validation recorded 452/452 library tests passing on PR #133's exact code/test head.

## Live Neon schema audit — read-only

Connected Neon project: `anime-nexus-core`, project ID `soft-frost-82308061`, default branch `main`, database `anime_nexus`.

A read-only Neon branch description showed only these public tables:
- `anime_identity_entities`
- `anime_identity_provider_identifiers`
- `anime_identity_repository_state`

The catalogue generation and active-pointer tables are absent. Therefore migrations 0002, 0003 and 0004 are committed in Git but have not been applied to the connected Neon main branch. This agrees with PR #108's explicit safety note that its migration was not applied.

No production schema or data was changed during this audit. The Neon migration tools require explicit user authorisation before applying schema changes to the parent branch. Do not attempt catalogue persistence, activation, or production ingestion until migrations 0002–0004 have been reviewed and explicitly authorised/applied.

## Corrected next steps

1. Stop duplicate implementation work: PR #108 already provides the persistence layer.
2. Review the SQL migrations in order (0002 → 0003 → 0004) and verify their compatibility on a disposable Neon branch using the approved prepare/test workflow.
3. Obtain explicit authorisation before applying the migrations to Neon main. The current user instruction to continue is not sufficient authorisation for a production database schema write.
4. After authorised application, verify the three catalogue tables, constraints, trigger and singleton pointer exist; then run a read-only repository health check.
5. Keep production ingestion and generation activation separate. Do not crawl, persist or activate a catalogue until the user explicitly approves that operation.
6. Resume recommender evaluation on the latest main; do not base further feature work on this documentation-only branch unless a focused audit fix is identified.

## Branch note

This branch currently contains only this checkpoint document and is 1 commit ahead / 0 behind main. Its purpose is to preserve the audit correction and operational blocker, not to introduce duplicate persistence code.
