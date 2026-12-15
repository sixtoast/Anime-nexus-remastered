# Consistent batch hydration of resolved anime identities — 2026-12-15

## Why this step exists

The production catalogue builder requires complete Nexus-owned `ResolvedAnimeIdentity` values. The current identity repository exposes batch provider-ID-to-canonical-ID assignments, but hydrating the full mapping status, evidence and all provider aliases with `readByIdentifier` would require one database round-trip per catalogue item. That is not acceptable for a large catalogue and risks inconsistent snapshots if the identity revision changes between reads.

## Contract

- Add `readResolvedIdentities(identifiers)` to `AnimeIdentityRepository`.
- Return the repository revision, exact requested assignments, and one complete identity per unique canonical ID.
- All data is read inside one repeatable-read, read-only PostgreSQL transaction.
- Hydration uses bounded set-based queries for canonical entities and all provider aliases; no per-record query loop.
- The identity repository remains the source of truth for mapping status and evidence. Provider record metadata is not used to reconstruct or upgrade identity status.
- Reject malformed canonical IDs, missing entity rows, unexpected aliases and requested assignments not represented in the hydrated identity.

## Files in this step

- `lib/anime-identity-repository.ts`
- `lib/postgres-anime-identity-repository.ts`
- `lib/anime-identity-repository.test.ts`
- `lib/postgres-anime-identity-repository.test.ts`
- `lib/anime-identity-orchestration.test.ts` (fake repository implements the expanded contract)

## Safety boundaries

- Read-only operation; no canonical identity creation, alias assignment or revision writes.
- No benchmark ID use.
- No UI, API route or recommendation scoring changes.
- The returned revision must be carried through the future catalogue build and checked again at activation.

## Validation status

CI pending. The tests use an injected fake PostgreSQL pool and verify consistent batch hydration, cross-provider evidence validation, missing-entity rejection and transaction boundaries. No live Neon connection is used.
