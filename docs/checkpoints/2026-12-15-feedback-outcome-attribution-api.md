# Feedback outcome-attribution service API checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/feedback-outcome-attribution-api`  
**Base:** `11cbf4d39f86ed20b5af83c3b0cf5f346796ada0`  
**Scope:** Backend feedback-service read API. No UI changes.

## Why this step

The pure outcome-attribution projection already joins interactions to the exact impression that caused them, but consumers still had to read the ledger and call the projection themselves. The feedback service should expose this read model with its source revision and consent race protection.

## Changes

- Add `outcomeAttribution()` to `RecommendationFeedbackService`.
- Return the exact ledger revision used with the derived outcome-attribution object.
- Verify the revision after projection; retry up to three times when another tab writes.
- If consent is withdrawn during the read, return the latest inactive projection rather than the pre-withdrawal exposure data.
- Under sustained ledger mutations, return a null attribution rather than unverified output.
- Add tests for linked like attribution, elapsed time, revision metadata and consent withdrawal during projection.

## Deliberate boundaries

- Read-only projection; no preference evidence is created and no behaviour is assigned an implicit positive/negative score.
- Completion, open, save and exposure remain distinct signals; no-interaction remains unlabelled.
- No storage schema, UI, provider, paid inference or ranking changes.

## Validation

Library CI passed: 272 tests across 39 suites, 0 failures. The quality workflow's artwork-analysis and layout-selector checks passed. Application typecheck failed only on the pre-existing, untouched UI mismatch at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` versus the approved-artwork shape); the build was skipped after that failure. No new feedback-service or outcome-attribution type errors remained.
