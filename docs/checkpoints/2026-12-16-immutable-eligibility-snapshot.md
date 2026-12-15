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
