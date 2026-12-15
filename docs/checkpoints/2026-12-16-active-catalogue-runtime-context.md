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


## Final validation and merge

- PR #122 merged by squash into `main` as `e0fe2fee834f1ff0c2c92678c61e82f12ade1fc8`.
- Exact tested PR head: `b8a9730ac30162dc5fbe1cb19d90f1fa926da2a2`.
- Domain/library workflow run `49662206514`: **422/422 passed**, 0 failed.
- Quality workflow run `49662206449`: artwork analysis and artwork layout selector passed; type-check failed only on the known unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing). No new backend TypeScript errors were reported; application build skipped because the type-check failed.
- The Vercel deployment status was rate-limited for 24 hours; this did not affect GitHub Actions library/quality validation or the merge.
- No UI, route, DB migration application, DB write, catalogue persistence/activation, ingestion or scoring-weight changes occurred.
