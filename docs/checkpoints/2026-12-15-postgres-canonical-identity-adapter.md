# PostgreSQL canonical identity adapter — 2026-12-15

## Scope

Backend-only implementation. No UI, page, route, catalogue presentation or recommendation scoring changes.

## Dedicated database

- Provider: Neon Postgres, free organisation.
- Project: `anime-nexus-core`
- Project ID: `soft-frost-82308061`
- Region: `aws-sa-east-1`
- PostgreSQL: 17
- Database: `anime_nexus`
- Default branch: `main`
- Default compute: 0.25 CU minimum/maximum; account-enforced scale-to-zero settings are retained.
- The separate `elara-core` project was not accessed or modified.
- No paid plan or upgrade was selected.

## Applied schema

Migration `db/migrations/0001_canonical_anime_identity.sql` was applied through a temporary Neon branch and verified before promotion.

Tables:
- `anime_identity_repository_state`: singleton global revision row.
- `anime_identity_entities`: canonical Nexus IDs, mapping status and evidence.
- `anime_identity_provider_identifiers`: unique provider/provider-ID aliases with a foreign key to the canonical entity.

Constraints enforce the canonical ID namespace, supported providers, unique provider aliases, valid mapping states and JSON evidence shape. The alias-to-entity foreign key prevents orphan records.

## Adapter

- `lib/postgres-anime-identity-repository.ts`
- Uses the Node `pg` driver and the dedicated `ANIME_NEXUS_DATABASE_URL` environment variable. It deliberately does not fall back to generic `DATABASE_URL`, to prevent accidental connection to another project.
- Read operations use repeatable-read, read-only transactions.
- Writes lock the singleton revision row, check the expected revision, reject conflicting alias assignments, then persist the entity, aliases and revision in one transaction.
- Alias writes are idempotent for an already assigned alias pointing to the same canonical ID.
- Pool is bounded to three connections; TLS certificate verification remains enabled.
- No database connection string is stored in source control or this checkpoint.

## Tests

`lib/postgres-anime-identity-repository.test.ts` covers:
- Read snapshot transaction and exact identifier lookup.
- Duplicate request rejection before opening a connection.
- Atomic entity/alias/revision commit sequence.
- Stale revision rejection before writes.
- Conflicting provider alias rejection before writes.

The test pool is a deterministic fake for transaction ordering and error behaviour. It does not replace live PostgreSQL integration tests.

## Deployment boundary

The Vercel free daily deployment limit was reached earlier. No deployment was attempted as part of this checkpoint. The Vercel runtime still needs `ANIME_NEXUS_DATABASE_URL` configured as a secret environment variable before the adapter can be used by a server route. Do not wire the adapter into application request paths until that secret is configured and live integration checks pass.

## Next

1. Run library tests and type-check on this branch.
2. Fix any adapter/test issues before merge.
3. Merge and synchronise branch.
4. Configure the dedicated connection string in Vercel without printing or committing it.
5. Add live Neon integration tests for uniqueness, concurrent revision conflicts, rollback and repeat commits.
6. Only then add the production identity-resolution orchestration layer.
