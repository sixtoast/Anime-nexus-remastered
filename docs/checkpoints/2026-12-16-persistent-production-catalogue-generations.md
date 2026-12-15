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
