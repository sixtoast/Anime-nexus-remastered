# Production catalogue build and activation orchestration — 2026-12-15

## Objective

Connect the production catalogue snapshot builder (PR #107) to persistent generation storage and atomic activation (PR #108), without changing UI, routes, recommendation scoring, provider ingestion, or identity assignments.

## Workflow

1. Accept a bounded batch of live `AnimeDetailRecord` values from an upstream ingestion caller.
2. Validate unique positive AniList IDs before touching repositories.
3. Resolve all AniList identifiers in one `readResolvedIdentities` call. This returns assignments, complete Nexus identities and one consistent identity revision.
4. Construct the AniList-ID-to-resolved-identity map only from exact repository assignments.
5. Build the deterministic immutable production snapshot using that identity revision.
6. Persist and re-read/validate the content-addressed generation through the catalogue repository.
7. Read the current active pointer and activate with compare-and-swap using both the observed pointer ID and the identity revision from step 3.

## Concurrency and safety

- Identity revision changes between steps 3 and 7 are rejected by activation; the persisted but inactive generation remains harmless and auditable.
- A concurrent active-pointer update is rejected by compare-and-swap.
- No identity is minted or written by this orchestration layer.
- Adult or unknown records and records without an exact canonical identity assignment remain excluded by the snapshot builder.
- Empty or wholly unresolved batches fail closed before persistence.
- No crawling, scheduling, HTTP route, UI or scoring changes are included.

## Files

- `lib/production-catalogue-orchestration.ts`
- `lib/production-catalogue-orchestration.test.ts`

## Operational prerequisites

The persistent catalogue migration from PR #108 must be applied through the approved Neon migration process before invoking the PostgreSQL catalogue repository in production. A bounded upstream ingestion job must supply live records; this orchestration deliberately does not invent a catalogue source or run provider crawls.

## Validation status

CI pending.
