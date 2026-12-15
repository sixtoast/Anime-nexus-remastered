# Unified recommendation orchestration checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/unified-recommendation-orchestration`  
**Base:** `17bf01474721a30f19a68922ec6a8844bc1eeb04`  
**Scope:** Backend-only orchestration contract. No UI changes.

## Why this step

The backend now has independent contracts for multi-channel retrieval, hard eligibility, preference matching, ranking evidence, list optimisation and structured explanations. The recommendation specification calls for one shared service boundary so product surfaces cannot quietly diverge into separate recommendation pipelines.

## Changes

- Add `lib/recommendation-service.ts` as a versioned orchestration facade.
- Compose retrieval and eligibility before any scoring.
- Match each eligible candidate against stable, recent, session and taste-cluster evidence.
- Assemble provenance-preserving ranking evidence and structured explanations.
- Require an injected, versioned scoring policy; reject non-finite or out-of-range scores instead of clamping.
- Require explicit list and explanation policies; cap output length to the request limit.
- Preserve retrieval diagnostics and return excluded / needs-evidence candidates separately.
- Fail closed if an eligible candidate lacks its canonical ItemProfile.
- Add integration tests for stage composition, request limits, unknown eligibility evidence, missing item profiles and scorer validation.

## Deliberate boundaries

- No production ranking weights are introduced or calibrated.
- The scoring callback is an integration seam, not proof of recommendation quality; it must be benchmarked before production use.
- Candidates with unresolved hard-constraint evidence are not scored.
- This step returns structured explanations, not generated prose.
- Impression persistence remains a separate ledger operation; this service has no hidden storage side effects.
- No provider, UI, artwork, styling, paid inference or cloud-sync code is changed.

## Validation

Library CI passed: 250 tests across 36 suites, 0 failures. The quality workflow's artwork-analysis and layout-selector checks passed. Application typecheck then failed only on the pre-existing, untouched UI mismatch at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` versus the approved-artwork shape); the build was skipped after that failure. No orchestration-service type errors remained on the final run.
