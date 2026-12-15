# Production recommendation runtime composition — 2026-12-16

## Objective

Create one deterministic backend adapter that assembles the existing production catalogue, eligibility metadata, consented preference evidence and local retrieval index into the already-established unified recommendation service. This closes the current integration gap without inventing a ranking model or touching the UI.

## Current gap

- `recommendAnime` is the sole orchestration facade, but every caller must currently assemble a matching `LocalAnimeIndex`, `ItemProfile` map, preference profile and aggregates, source-attributed eligibility records, snapshot ID, freshness policy and user eligibility state.
- The production catalogue snapshot and production eligibility adapter are separate. There is no single guard ensuring they refer to the same catalogue generation and canonical identity set.
- The recommendation spec requires one service path, deterministic evidence, explicit consent and unknown metadata remaining unknown.
- Scoring remains injected and must remain so until the human-labelled benchmark supports calibration.

## Planned implementation

1. Add a pure `runProductionRecommendation` adapter around the existing `recommendAnime` service.
2. Accept only a validated `ProductionCatalogueSnapshot`, its bounded live `AnimeDetailRecord[]` hydration batch, and the already-resolved AniList-to-canonical identity map.
3. Verify the snapshot's declared profile count, unique canonical IDs and generation ID; verify every produced eligibility record maps to an ItemProfile in that exact snapshot. Missing provider facts remain unknown; no inferred fields are added.
4. Build the local index and canonical ItemProfile map from the exact immutable snapshot profiles.
5. Build the stable/recent/session/taste-cluster preference profile and aggregate windows from the append-only preference evidence projection. Require an explicit learning-consent state; on withdrawal, ignore supplied preference evidence entirely.
6. Require an explicit field-specific eligibility freshness policy, user eligibility state, request timestamp and injected scoring/list/explanation policies. No default scorer, weights, or freshness TTL.
7. Return the existing `RecommendationServiceResult` plus runtime diagnostics that identify snapshot ID, identity revision, indexed profiles, mapped eligibility records, missing eligibility records, and whether preference evidence was used.
8. Test generation/profile mismatches, canonical identity mismatches, adult/unresolved exclusions, consent withdrawal, unknown hard-constraint abstention, stale evidence, deterministic repeatability, and scorer injection.
9. Document the composition boundary and update this checkpoint with exact-head CI results.

## Safety boundaries

- No UI changes, route creation, external provider calls, paid APIs or model inference.
- No production DB migration/write, identity mutation, catalogue activation or scheduled ingestion.
- No ranking weights or benchmark calibration; scorer must be explicitly injected.
- No preference evidence used when learning consent is withdrawn.
- No assumptions about language, dub, content warnings or streaming availability.

## Acceptance criteria

- One pure function wires production snapshot + eligibility + consented preference evidence into the single recommendation service.
- All component contracts remain independently testable.
- Unknown/stale hard-constraint evidence never reaches the scorer.
- Library tests pass; quality has no new backend TypeScript errors beyond the documented UI baseline.
- Merge only after exact-head CI inspection, then reset branch to main and verify 0 ahead / 0 behind.
