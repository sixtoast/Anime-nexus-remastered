# Active production catalogue runtime context — 2026-12-16

## Objective

Expose one validated, generation-consistent runtime context from the immutable production catalogue so the unified recommender can consume the active catalogue without callers rebuilding indexes or separately retaining raw AniList records.

Schema v3 now stores eligibility metadata content in the same immutable content hash as ItemProfiles. The repository can read the active pointer and generation separately, but callers need a single repeatable-read boundary and a deterministic runtime projection.

## Planned implementation

1. Inspect the current schema-v3 snapshot, eligibility content adapter and PostgreSQL repository.
2. Add a pure runtime-context builder that validates a snapshot and creates:
   - `LocalAnimeIndex`;
   - `itemProfilesById`;
   - `eligibilityMetadataById` with the exact generation ID attached;
   - generation ID, identity revision and counts.
3. Add a repository read operation that reads identity revision, active pointer and immutable generation payload in one repeatable-read, read-only transaction.
4. Return no snapshot when no generation is active. If the active pointer is stale against the identity revision, fail closed with an explicit typed error rather than serving stale identities.
5. Validate that the generation payload agrees with pointer generation ID, identity revision, profile count and content hash before returning runtime context.
6. Add tests for valid context creation, mismatched metadata, missing active generation, stale pointer, missing payload and concurrent pointer consistency.
7. Update architecture/checkpoint docs and run exact-head CI.

## Safety boundaries

- Backend only; no UI, route or scoring changes.
- No Neon migration application, DB writes, ingestion, generation persistence or activation.
- No new AniList network requests or raw provider retention.
- No scorer weights, benchmark labels or paid APIs.
- The new repository operation is read-only and uses one database snapshot.

## Acceptance criteria

- Every profile has exactly one eligibility metadata record with the same canonical ID.
- Eligibility records are attached to the exact immutable generation ID.
- Index, profiles and eligibility map are derived from the same validated snapshot.
- Active pointer and generation are read in one repeatable-read transaction.
- A stale active pointer cannot be served.
- Existing library tests pass; quality logs contain no new backend TypeScript errors beyond the known UI baseline issue.


## Implementation on feature branch

- Added `lib/production-catalogue-runtime.ts` with `createProductionCatalogueRuntimeContext()`.
- It validates one schema-v3 immutable generation and materialises the local index, canonical-ID keyed ItemProfile map and eligibility map. Eligibility records receive the exact generation ID only after snapshot validation.
- Added `PostgresProductionCatalogueRepository.readActiveGenerationSnapshot()`. It reads identity revision, active pointer and generation payload in one repeatable-read, read-only transaction.
- The repository returns explicit `empty`, `stale` or `ready` states. Stale pointers expose no generation payload. Missing payloads and stored-row/payload mismatches fail closed.
- Added tests for paired runtime map consistency, tampered snapshot rejection, active generation read ordering, empty catalogue, stale identity pointer and missing generation payload.
- Updated `docs/RECOMMENDATION_ENGINE_SPEC.md` with the production read boundary.

## Validation

Pending exact-head CI. No merge or production database operation has been performed.
