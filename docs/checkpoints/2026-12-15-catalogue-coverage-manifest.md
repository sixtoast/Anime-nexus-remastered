# Production catalogue coverage manifest — 2026-12-15

## Why this change is required

The AniList production page source intentionally respects the provider's 5,000-record maximum Page depth. A page source or one sort window must not be mistaken for a complete provider catalogue. Before a crawl coordinator can activate a generation, the snapshot itself must carry an integrity-protected statement of exactly which bounded discovery slices were fetched and whether the provider had more results beyond each configured window.

## Schema v2

- Bumps `ProductionCatalogueSnapshot` from schema version 1 to 2.
- Adds a deterministic `coverage` manifest to the snapshot and SHA-256 content hash.
- Scope is explicitly `bounded-discovery-cohort`; it does not claim to contain every AniList anime.
- Records provider, configured sort slices, page size, max pages, fetched page count, source record observations, and whether a slice reached its 5,000-record window while more provider pages remained.
- Records total source observations, unique provider records after deduplication, and duplicate observations across slices.
- Validates unique sorted sort slices, provider pagination bounds, bounded-window semantics and reconciled counts.
- Requires the unique record count to match the deduplicated input records passed to the production snapshot builder.
- The generation hash now covers coverage metadata, so two otherwise identical profile sets with different source coverage cannot share a generation ID.
- Created-at timestamps remain excluded from the content hash to preserve content-addressed idempotency.

## Database migration

- Adds `db/migrations/0003_catalogue_coverage_manifest.sql` to update the generation table schema-version constraint from 1 to 2.
- This migration is not applied automatically and has not been run against Neon.

## Files

- `lib/production-catalogue-snapshot.ts`
- `lib/production-catalogue-snapshot.test.ts`
- `lib/postgres-production-catalogue-repository.test.ts`
- `db/migrations/0003_catalogue_coverage_manifest.sql`

## Safety boundaries

- No live catalogue crawl, AniList API request, identity write, generation persistence or activation.
- No UI/API route/scorer changes.
- No benchmark profiles or synthetic IDs.
- The future coordinator must only mark a run ready after every configured slice has been fetched through its declared window and all page checkpoints reconcile. The bounded manifest records when more provider data exists beyond a window.

## Validation status

CI pending.

## Orchestration integration

- `buildAndActivateProductionCatalogue` now requires a coverage manifest and passes it into snapshot construction. It cannot persist or activate a generation without reconciled coverage metadata.
- Existing orchestration tests were updated to supply explicit bounded coverage for each fixture.

## Validation

- Library suite: **384/384 passed**.
- Quality workflow: artwork checks and all 384 tests passed.
- Application type-check fails only at the known, unrelated UI issue `app/anime/[id]/page.tsx:83` (`ArtworkResolution` union not assignable to the approved-artwork-only prop). No new backend or test TypeScript errors.
- Migration `0003_catalogue_coverage_manifest.sql` is not applied to Neon.
