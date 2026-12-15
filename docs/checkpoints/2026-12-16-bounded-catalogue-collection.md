# Bounded production catalogue collection coordinator — 2026-12-16

## Objective

Connect the existing single-page AniList production source and bounded exact-ID hydrator into a deterministic collection stage that supplies the existing production catalogue builder with a reconciled record batch and honest coverage manifest.

## Implementation on feature branch

- Added `lib/production-catalogue-collection.ts` with `collectBoundedProductionCatalogue()`.
- Validates one to three unique discovery sorts and each page-size/page-count window against AniList's 5,000-record bound.
- Fetches each sorted slice sequentially and follows only `hasNextPage`. Any unavailable page, mismatched page metadata, invalid ID or short continuation page aborts.
- Records all provider observations, deduplicates IDs across pages/slices and sorts the unique IDs.
- Rehydrates exact IDs in groups of at most 500 using the existing `getAnimeDetailsBatch` adapter (which makes provider requests in groups of at most 50). Custom hydrators are held to the same exact ID/order/count contract.
- A missing or unavailable hydration batch aborts; no partial record list or coverage manifest is returned.
- Coverage records source observations, unique IDs, duplicate observations and `hasMoreBeyondWindow` for slices that end at their configured limit while the provider still has pages.
- Returns rehydrated records and coverage only. It does not resolve identities, persist/activate generations, apply migrations or schedule jobs.
- Added tests for multi-slice order, duplicate reconciliation, bounded-window continuation, failed pages, missing/reordered hydration, 500-ID batch boundaries and request pacing.
- Updated `docs/RECOMMENDATION_ENGINE_SPEC.md`.

## Safety boundaries

- No UI or route changes.
- No DB reads/writes, identity mutations, generation persistence or activation.
- No automatic scheduled job.
- No claims that the bounded discovery cohort is the entire AniList catalogue.
- Rehydrated exact-ID records, not potentially inconsistent discovery-page copies, are the only records returned for production snapshot construction.
- No paid APIs or inference.

## Validation

Pending exact-head CI. No database or production operation has been performed.


## Final validation and merge

- PR #126 merged by squash into `main` as `a079b607ea79b1f22377f6ddef5e6f18494d6cee`.
- Exact tested PR head: `9ec18fe7e269f5cdf2a052ff46c97448cf513a28`.
- Domain/library workflow run `49663411345`: **431/431 passed**, 0 failed.
- Quality workflow run `49663411033`: artwork analysis and artwork layout selector passed; type-check failed only on the known unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing). No new backend TypeScript errors were reported; application build skipped because the type-check failed.
- Vercel deployment status remains rate-limited for 24 hours; this is separate from GitHub Actions validation.
- No UI, route, DB migration application, DB write, identity mutation, catalogue persistence/activation or scheduled job occurred.
