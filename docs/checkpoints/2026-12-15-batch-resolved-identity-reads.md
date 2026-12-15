# Consistent batch hydration of resolved anime identities — 2026-12-15

## Why this step exists

The production catalogue builder requires complete Nexus-owned `ResolvedAnimeIdentity` values. The identity repository exposed batch provider-ID-to-canonical-ID assignments, but hydrating mapping status, evidence and all provider aliases with `readByIdentifier` would require one database round-trip per catalogue item. That is not acceptable for a large catalogue and risks inconsistent snapshots if the identity revision changes between reads.

## Contract and implementation

- Added `readResolvedIdentities(identifiers)` to `AnimeIdentityRepository`.
- Returns the repository revision, exact requested assignments, and one complete identity per unique canonical ID.
- All data is read inside one repeatable-read, read-only PostgreSQL transaction.
- Hydration uses set-based queries for canonical entities and all provider aliases; no per-record query loop.
- The identity repository remains the source of truth for mapping status and evidence. Provider record metadata is not used to reconstruct or upgrade identity status.
- Rejects malformed canonical IDs, missing entity rows, unexpected aliases and requested assignments not represented in the hydrated identity.
- Updated repository fakes to satisfy the expanded contract.

## Files in this step

- `lib/anime-identity-repository.ts`
- `lib/postgres-anime-identity-repository.ts`
- `lib/anime-identity-repository.test.ts`
- `lib/postgres-anime-identity-repository.test.ts`
- `lib/anime-identity-orchestration.test.ts`
- `lib/anime-identity-audit-reconciliation.test.ts`

## Safety boundaries

- Read-only operation; no canonical identity creation, alias assignment or revision writes.
- No benchmark ID use.
- No UI, API route or recommendation scoring changes.
- The returned revision must be carried through the future catalogue build and checked again at activation.

## Validation

- Library suite: **364/364 passed**.
- Quality workflow artwork checks passed and all 364 tests passed.
- Application type-check reports only the existing unrelated UI error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` not assignable to the approved artwork type). No new backend or test TypeScript errors remain.
- Tests use an injected fake PostgreSQL pool. No live Neon connection or database writes were used.
