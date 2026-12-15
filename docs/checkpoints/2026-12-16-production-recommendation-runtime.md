# Production recommendation runtime composition — 2026-12-16

## Objective

Create one deterministic backend adapter that assembles the existing production catalogue, consented preference evidence and local retrieval index into the established unified recommendation service. This closes the current integration gap without inventing a ranking model or touching the UI.

## Architecture findings

- `recommendAnime` is the sole orchestration facade, but callers currently assemble the index, ItemProfile map, preference profile and aggregates, eligibility metadata, snapshot ID, freshness policy and user eligibility state themselves.
- The current `ProductionCatalogueSnapshot` is schema v3. It already commits source-attributed eligibility metadata into the same content hash as its ItemProfiles. Do not rebuild eligibility from a second provider fetch or accept metadata from another generation.
- `validateProductionCatalogueSnapshot` verifies the content hash, generation ID, profile ordering and eligibility/profile identity alignment. `createLocalAnimeIndexFromSnapshot` validates and builds the local index.
- The preference feedback service exposes consent-aware preference evidence. This runtime adapter accepts that projection and independently requires an explicit consent state so a withdrawn state always overrides an accidentally supplied cached projection.
- Scoring remains injected; no ranking weights or quality claims are introduced before human-labelled evaluation.

## Implementation

- Added `lib/production-recommendation-runtime.ts` with pure `runProductionRecommendation`.
- It validates and indexes the exact immutable schema-v3 snapshot, creates the canonical ItemProfile map, and binds snapshot eligibility content to that exact generation ID using `attachProductionEligibilityMetadataSnapshotId`.
- It constructs stable/recent/session/taste-cluster preferences and aggregate windows from preference evidence.
- If learning consent is withdrawn, it discards the supplied preference evidence before profile construction and aggregation.
- It passes the resulting components to the one existing `recommendAnime` service. Freshness policy, user state, scoring policy, list policy and explanation policy remain explicit caller inputs.
- It returns the normal recommendation result plus generation/identity/index/eligibility/consent diagnostics.
- Added `lib/production-recommendation-runtime.test.ts` for composition, consent withdrawal, consented evidence, stale hard-constraint abstention before scoring, snapshot hash rejection and deterministic repeated output.

## Safety boundaries

- No UI changes, route creation, external provider calls, paid APIs or model inference.
- No production DB migration/write, identity mutation, catalogue activation or scheduled ingestion.
- No ranking weights or benchmark calibration; scorer remains explicitly injected.
- No preference evidence is used when learning consent is withdrawn.
- No assumptions about language, dub, content warnings or streaming availability.

## Validation

Pending exact-head CI. Do not merge until the library suite passes and quality logs are inspected for new backend TypeScript errors.
