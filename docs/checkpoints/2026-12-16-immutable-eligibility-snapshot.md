# Immutable eligibility metadata inside production catalogue generations — 2026-12-16

## Architecture decision

Persist eligibility metadata as part of the existing immutable `recommendation_catalogue_generations.payload`, not in a separate mutable/independently versioned table.

Reason: the current generation ID is content-addressed from the catalogue snapshot. A separate table keyed only by generation ID would permit eligibility facts to change without changing the generation identity. Embedding the eligibility records in the snapshot payload and including them in the content hash ensures one generation ID commits to the exact profile and hard-eligibility facts together.

## Planned implementation

1. Refactor the production eligibility adapter to expose a content record that omits `catalogueSnapshotId`. The catalogue generation ID does not exist until after the content hash is computed, so this avoids a circular hash.
2. Build one eligibility metadata record for every included production ItemProfile, using the same resolved identity map and adult/unknown exclusions.
3. Add the sorted eligibility record array to `ProductionCatalogueSnapshot`, bump the TypeScript snapshot schema from v2 to v3, and include eligibility records in the content SHA-256 and generation ID.
4. During snapshot validation, enforce exact one-to-one canonical-ID correspondence between profiles and eligibility records, strict sorting, known-fact provenance, field validation, timestamp chronology and generation ID binding when records are hydrated for the recommendation service.
5. Add migration `0004` to upgrade the database schema-version constraint from 2 to 3 and require an eligibility metadata JSON array matching `profile_count`. Do not apply it to Neon.
6. Update the PostgreSQL repository tests to validate schema-v3 snapshot payload round trips and tamper detection. The repository already stores the complete immutable snapshot JSONB payload, so no new SQL write API is required.
7. Add tests proving that changes to eligibility facts change the generation ID, metadata cannot be omitted/duplicated/reordered/mismatched, and stale metadata remains persistable but hydrates as unknown under the request-time freshness policy.
8. Update documentation and this checkpoint.

## Safety boundaries

- No UI or recommendation ranking changes.
- No Neon migration application, DB writes, identity backfill or production catalogue activation.
- No paid services or inference.
- No guessed eligibility facts: dub, audio languages, content warnings and availability remain unknown.
- Preserve the existing active-generation compare-and-swap and identity-revision protections.

## Acceptance criteria

- Snapshot v3 hash commits to both ItemProfiles and eligibility metadata.
- Every profile has exactly one metadata record with the same canonical ID.
- Metadata records are immutable with the rest of the generation payload.
- The generation ID cannot be reused for changed eligibility content.
- Existing 405+ library tests pass; quality has no new backend TypeScript errors beyond the known unrelated UI baseline issue.
- Branch merges only after exact-head CI inspection, then resets to `main` and compares 0 ahead / 0 behind.


## Implementation progress

- Refactored `production-eligibility-metadata.ts` to produce hashable content records without `catalogueSnapshotId`, then attach the generation ID after hashing. The existing full-record wrapper remains available for callers that already know the generation ID.
- Bumped `ProductionCatalogueSnapshot` to schema v3 and added sorted eligibility metadata content to the immutable payload and SHA-256 hash.
- Snapshot building now uses the same live records and resolved identity map as ItemProfile construction, and requires a one-to-one match between profiles and eligibility records.
- Snapshot validation checks metadata count/order/identity, capture timestamp, source provenance for every known fact, fact schemas and provenance chronology. It binds the computed generation ID only after the content hash is verified.
- Added `db/migrations/0004_catalogue_eligibility_metadata.sql`: updates the schema-version constraint to 3 and requires an eligibility JSON array whose length matches profile_count. Migration remains unapplied.
- Updated adapter documentation to describe schema-v3 immutable binding.
- Added tests for eligibility-only provenance changes changing the generation ID even when ItemProfile content is unchanged, exact metadata/profile identity alignment, missing provenance rejection, no circular generation-ID field in the hashed content, and request-time freshness downgrade after persistence.
- Pending exact-head CI. No DB migration or production catalogue activation has been performed.


## Pull request

- PR #118 merged into `main` as `bd273280c8c3cce2b72926c7228fec27e8cff373`.
- Migration `0004` is committed only; it has not been applied.

- Eligibility content records retain each provider record's own retrieval/capture timestamp, not the later catalogue build time. This keeps content-addressed generation IDs stable when identical source evidence is rebuilt at a different wall-clock time; snapshot validation only requires each record capture to be no later than generation creation.


## CI feedback and fixes

- Initial library runs exposed two test issues, not snapshot implementation failures:
  - The pre-existing idempotent-generation test expected equal generation IDs across different build times. Eligibility content now uses each source record's own capture/retrieval timestamp rather than the later build timestamp; the latest run confirmed this idempotency test now passes.
  - The persisted-tamper test attempted to mutate the deeply frozen object returned by the fake repository's first validation read. It now deep-clones the JSON payload before simulating database tampering.
- The earlier quality workflow stopped at its artwork-layout selector because the shared library test command included the failing tamper test. The next exact-head run must confirm the test fix and continue through type-check.


## Final validation (source/test head `7b74ca5967822017845c92aa7d8be12acae2bd49`)

- Domain/library tests: **411/411 passed**, 0 failed (run `49661141037`).
- Quality workflow: artwork analysis and artwork layout selector passed. Type-check failed only on the existing unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing); no new backend TypeScript errors were reported. Build was skipped because type-check failed (run `49661141013`).
- The only commit after the tested source/test head is a documentation-only checkpoint update; implementation and tests are unchanged.
- Migration `0004_catalogue_eligibility_metadata.sql` is committed but remains unapplied. No production DB writes or catalogue activation occurred.


## Merge and branch cleanup

- PR #118 merged by squash into `main` as `bd273280c8c3cce2b72926c7228fec27e8cff373`.
- Merge followed 411/411 passing library tests and quality logs showing no new backend TypeScript errors beyond the known unrelated UI baseline failure.
- Reset `backend/immutable-eligibility-snapshot` to `main` and verified identical comparison (0 ahead / 0 behind).
- Migration `0004_catalogue_eligibility_metadata.sql` remains unapplied; no Neon writes or production catalogue activation occurred.
