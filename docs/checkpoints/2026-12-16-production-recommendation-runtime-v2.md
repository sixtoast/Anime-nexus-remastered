# Production recommendation runtime composition — 2026-12-16

## Objective

Compose one validated production catalogue generation and one revision-verified consented preference snapshot into the existing unified recommendation service.

## Architecture findings and required alignment

- `recommendAnime` is the single orchestration facade, but callers previously had to assemble its index, ItemProfile map, eligibility map and preference projections.
- Production catalogue schema v3 already commits eligibility metadata into the same content hash as its ItemProfiles. The runtime must use those exact facts and bind them to the same generation ID, never fetch or reconstruct a parallel eligibility dataset.
- The newly merged `RecommendationFeedbackService.buildPreferenceSnapshot()` is the required preference boundary. It builds user profile and aggregates from the same evidence array, `asOf`, aggregation policy and revision-verified ledger snapshot. Do not independently accept arbitrary evidence or a separately assembled preference profile.
- Scoring remains injected; no ranking weights or quality claims are introduced before human-labelled evaluation.

## Implementation on the feature branch

- Added `lib/production-recommendation-runtime.ts` with asynchronous `runProductionRecommendation`.
- It validates and indexes one immutable schema-v3 catalogue snapshot via `createLocalAnimeIndexFromSnapshot`, builds the canonical ItemProfile map and binds embedded eligibility content to the exact generation ID.
- It calls `feedbackService.buildPreferenceSnapshot()` with the exact snapshot profiles and request timestamp. Both preference projections therefore come from one consented, revision-verified ledger revision.
- If the feedback service returns null because consent is inactive/withdrawn or a stable revision cannot be verified, the runtime uses an empty cold-start profile and aggregates. It does not reuse caller-supplied or cached evidence.
- It passes the assembled inputs to the one existing `recommendAnime` service. Freshness, user eligibility, scoring, list and explanation policies remain explicit caller inputs.
- It returns the normal recommendation result plus catalogue generation/identity/index/eligibility and preference snapshot revision diagnostics.
- Added `lib/production-recommendation-runtime.test.ts` for composition, consent abstention, use of revision-verified preferences, stale hard-constraint abstention before scoring, snapshot hash rejection, preference timestamp mismatch and deterministic repeatability.
- Updated `docs/RECOMMENDATION_ENGINE_SPEC.md` with the runtime and coherent preference snapshot integration.

## Safety boundaries

- No UI changes, route creation, external provider calls, paid APIs or model inference.
- No production DB migration/write, identity mutation, catalogue activation or scheduled ingestion.
- No ranking weights or benchmark calibration; scorer remains explicitly injected.
- No preference evidence is used when the feedback service cannot return a consented, revision-verified snapshot.
- No assumptions about language, dub, content warnings or streaming availability.

## Validation

Pending exact-head CI on PR #120 replacement branch. Do not merge until the library suite passes and quality logs are inspected for new backend TypeScript errors.


## Exact-head CI validation

- PR #123 exact head `0929a60d01be121748fdb363f1531f2351b067b2`.
- Domain/library workflow run `49662530085`: **429/429 tests passed**, 0 failed.
- Quality workflow run `49662530367`: artwork analysis and artwork layout selector passed. Type-check failed only at the known unrelated UI baseline `app/anime/[id]/page.tsx:83` (TS2322, `ArtworkResolution` union not narrowed); no new backend TypeScript errors appeared. Build skipped after the baseline type-check failure.
- The earlier superseded PR #120 was closed without merging; its branch `backend/production-recommendation-runtime` was reset to current `main` and verified identical (0 ahead / 0 behind).
- PR #123 remains the active review candidate. No production DB migration/write, catalogue activation, identity mutation, ingestion scheduling or UI changes occurred.
