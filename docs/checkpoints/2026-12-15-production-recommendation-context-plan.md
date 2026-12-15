# Production recommendation context integration plan — 2026-12-15

## Objective

Connect the already-tested preference and eligibility stages to the real immutable production catalogue without changing the scorer, user interface, or persistence/activation lifecycle.

## Current architecture findings

- `recommendAnime` already composes retrieval, eligibility, preference matching, ranking evidence, injected scoring, list optimisation and explanations, but callers must independently supply the local index, ItemProfile map, eligibility map and catalogue snapshot ID.
- `createAniListEligibilityMetadata` is intentionally benchmark-only: it accepts `AniListBenchmarkSnapshot` and uses `benchmarkEntityId`. It must not be reused for production.
- `ProductionCatalogueSnapshot` stores validated canonical `ItemProfile[]` and has a content-addressed generation ID. It can be the single source for a production index, profile map and eligibility map.
- `RecommendationFeedbackService.buildProfile` checks consent and ledger revision consistency, but returns only `UserPreferenceProfile`. The recommendation service separately needs `AggregatedPreferenceProfile`; independently reading evidence for that second projection could create a revision mismatch.
- Eligibility metadata deliberately treats absent facts as unknown. AniList does not supply dub, audio-language or streaming availability evidence in the current adapter.

## Design

### A. Production catalogue context

Add a pure production adapter that accepts a validated `ProductionCatalogueSnapshot` and returns a coherent context:

- `catalogueSnapshotId = snapshot.generationId`
- `LocalAnimeIndex` created from the same validated snapshot
- `itemProfilesById` keyed by each profile's verified Nexus canonical ID
- `eligibilityMetadataById` generated only from those production profiles
- deterministic diagnostics for mapped, missing and unknown fields

Map only observed facts with their existing provenance/freshness. Do not use the benchmark adapter or benchmark entity IDs.

To retain structured content-tag eligibility without parsing the existing display string, add one `contentTag` observed fact per explicitly safe AniList tag. Preserve the existing aggregate `tags` fact for current search/display consumers.

Eligibility mapping:
- format, episode count, episode duration and release year: map only valid current source facts;
- content tags: collect individual safe `contentTag` facts;
- total movie runtime: remain unknown;
- audio languages, dub and availability: remain unknown.

AniList documents `Media.duration` as the general length of each anime episode in minutes, not a guaranteed total movie runtime. Do not infer total movie runtime from it.

### B. Consent-consistent preference context

Extend the feedback-service boundary with a method that produces both `UserPreferenceProfile` and `AggregatedPreferenceProfile` from one ledger snapshot:

1. Read one ledger revision.
2. Return `null` if recommendation-learning consent is inactive.
3. Project effective ledger events to preference evidence.
4. Build the profile and aggregate from that exact evidence array and the same `asOf` time.
5. Re-read the ledger and return only if the revision is unchanged.
6. Retry a bounded number of times after concurrent writes; fail closed with `null` under sustained churn or consent withdrawal.

The existing `buildProfile` API remains compatible and may delegate to the shared snapshot routine.

## Explicit non-goals

- No default scorer, ranking weights, calibrated outcome model or score tuning.
- No production recommendation API route or UI integration.
- No watchlist/library state adapter yet; blocked/hidden/seen/in-progress state remains an explicit caller input.
- No dub, language or provider availability inference.
- No database migration, Neon write, catalogue activation, scheduler, crawler or paid service.
- No use of benchmark snapshots, benchmark entity IDs or synthetic labels in production.

## Validation plan

### Production catalogue context tests
- canonical IDs come from production ItemProfiles, never benchmark IDs;
- snapshot content hash and identity consistency are validated before context creation;
- index, ItemProfile map, eligibility map and snapshot ID all derive from one generation;
- individual safe tags become exact content-tag facts; unsafe/unknown tags do not;
- stale/unknown/missing provenance remains unknown after metadata hydration;
- absent audio languages, dub, availability and total runtime remain `null`;
- AniList duration maps only to episode duration.

### Preference context tests
- consent inactive returns `null`;
- profile and aggregates share one source ledger revision and evidence set;
- concurrent append retries and returns a fresh matched pair;
- consent withdrawal during projection returns `null`;
- repeated revision churn fails closed after the bounded retry count;
- existing `buildProfile`, event projection, cache and retention behaviour remain unchanged.

## Implementation order

1. Add structured safe-tag facts to production ItemProfiles.
2. Add the production eligibility metadata adapter.
3. Add the single-generation production catalogue context builder.
4. Add the consent-consistent preference context method.
5. Add focused tests, docs and a completion checkpoint.
6. Run library and quality CI; merge only with passing domain tests and no new backend TypeScript errors. Reset the branch to `main` and verify 0 ahead / 0 behind.
