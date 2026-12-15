# Canonical identity resolution orchestration — 2026-12-15

## Scope

Backend-only orchestration over the identity resolver and repository port. No UI, route, catalogue hydration or recommendation scoring changes.

## Implementation

`lib/anime-identity-orchestration.ts` adds `resolveAndPersistAnimeIdentity`:
- Collects and deduplicates provider identifiers from the observed provider record and supplied mapping evidence.
- Reads all known assignments and the matching global repository revision in one repository snapshot.
- Delegates identity membership and conflict decisions to the existing pure resolver.
- Never persists conflicted identity components.
- Reuses existing canonical IDs and avoids writes when every resolved alias is already assigned.
- Atomically commits missing aliases through the repository port.
- Retries stale-revision and concurrent-alias conflicts with a fresh read, bounded to 1–5 attempts (default 3).
- Propagates unexpected storage/validation errors instead of masking them.

The resolver remains the authority on cross-provider identity: only authoritative evidence can connect provider IDs; title-match evidence is not an identity merge edge.

## Tests

`lib/anime-identity-orchestration.test.ts` covers:
- New provider-only identity creation.
- Reuse of an existing assignment without a redundant write.
- Verified cross-provider alias persistence.
- Existing canonical ID conflicts across authoritative evidence.
- Retry after optimistic revision conflict.
- Re-read and adoption of the winning canonical ID after an alias race.
- Evidence identifier deduplication.
- Bounded retry configuration validation.

## Runtime boundary

This orchestration is not yet called from the live catalogue or an API route. It must not silently assign canonical IDs to existing catalogue records until a deliberate backfill and review strategy is approved. The adapter remains server-only by usage convention and requires `ANIME_NEXUS_DATABASE_URL`.

## Next

Run library tests and type-check. If clean apart from the existing artwork type issue, merge and synchronise the branch. Then build a separate, audited identity ingestion/backfill pipeline with dry-run output and conflict review before wiring runtime reads.
