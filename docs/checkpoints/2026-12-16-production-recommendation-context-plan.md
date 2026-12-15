# Production recommendation context integration — revised plan (2026-12-16)

## Why this revision exists

PR #115 merged a production AniList eligibility adapter and a required field-specific `EligibilityMetadataFreshnessPolicy` into `main`. The first draft of this integration independently reimplemented that adapter. That overlapping implementation was closed and discarded rather than merged.

This plan reuses the merged adapter as the single source of production eligibility records.

## Existing production contracts to reuse

- `buildProductionEligibilityMetadata({ records, canonicalIdByAniListId, catalogueSnapshotId, capturedAt })` maps explicit AniList facts and excludes adult/unknown-adult records and unresolved identities.
- `hydrateCandidateEligibilityMetadata` requires a caller-supplied, versioned maximum-age policy for every eligibility field and validates observation/retrieval chronology.
- `recommendAnime` requires the same freshness policy and eligibility metadata map.
- `ProductionCatalogueSnapshot` stores canonical `ItemProfile[]`, generation ID and identity revision.
- `RecommendationFeedbackService.buildProfile` already checks consent and ledger revision stability, but returns only `UserPreferenceProfile`; the service also needs `AggregatedPreferenceProfile`.

## Design

### A. Single-generation production catalogue context

Add a pure context builder that accepts:
- a validated `ProductionCatalogueSnapshot`;
- the exact live `AnimeDetailRecord[]` used to build that generation;
- the matching AniList-ID to Nexus-canonical-ID map;
- an explicit `EligibilityMetadataFreshnessPolicy`;
- optional local-index policy.

The builder will:
1. Validate/deep-freeze the immutable production snapshot.
2. Call the already-merged `buildProductionEligibilityMetadata` with the snapshot generation ID and capture timestamp.
3. Verify metadata IDs exactly match snapshot profile IDs and that format, episode count, episode duration and release year facts agree with the corresponding production ItemProfiles.
4. Build the local index and canonical ItemProfile map from that same snapshot.
5. Validate eligibility provenance and policy through `hydrateCandidateEligibilityMetadata`.
6. Return the generation ID, identity revision, profile map, index, eligibility map, freshness policy and diagnostics as one typed context.

No AniList tags/genres are promoted into content warnings. Audio languages, dub, content warnings and streaming availability remain unknown.

### B. Consent-consistent preference context

Extend the feedback service with `buildPreferenceContext`, returning both `UserPreferenceProfile` and `AggregatedPreferenceProfile` from one consented ledger snapshot and one as-of instant.

- Read one ledger revision and check consent.
- Project preference evidence once.
- Build both projections from that same evidence array using a shared projection helper.
- Re-read the ledger before returning.
- Retry up to three times if a concurrent write changes the revision.
- Return `null` immediately if consent is inactive/withdrawn, or after sustained revision churn.

Keep the existing profile-only API backwards-compatible by delegating to the shared projection.

### C. Production recommendation service wrapper

Add a pure wrapper that connects:
- the production catalogue context;
- the consented preference context, or an empty deterministic cold-start projection when consent is inactive;
- explicit user state;
- explicit scorer, list and explanation policies;
- explicit retrieval policy where supplied.

The wrapper passes the same catalogue generation and freshness policy through to `recommendAnime`, validates that profile and eligibility maps are paired, and returns an audit envelope with catalogue generation, identity revision, preference source/revision and freshness policy version.

No default scorer, weights or freshness policy are invented.

## Non-goals

- No UI or API route changes.
- No default scoring policy, calibration or benchmark-label changes.
- No user-library/watchlist state adapter yet; caller continues to supply blocked/hidden/seen/in-progress state.
- No dub/language/content-warning/availability inference.
- No database migration, Neon write, catalogue activation, scheduler, crawler or paid service.

## Validation

- Production context uses only verified canonical IDs and the exact existing PR #115 adapter.
- Every eligibility record matches the snapshot generation, capture time and corresponding ItemProfile facts.
- Field-specific freshness policy is required and validated; expired facts downgrade to unknown.
- Unsupported provider fields remain null.
- Profile and aggregate projections share one ledger revision/evidence set.
- Consent withdrawal and repeated concurrent writes fail closed.
- Cold-start path uses no historical preference evidence.
- Wrapper rejects mismatched catalogue generations and mismatched as-of timestamps.
- Library tests pass; quality has no new backend TypeScript errors beyond the known unrelated UI baseline.
- Merge only after exact-head CI inspection, then reset branch to main and verify 0 ahead / 0 behind.
