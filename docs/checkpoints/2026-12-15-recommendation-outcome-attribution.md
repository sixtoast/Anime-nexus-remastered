# Recommendation outcome attribution checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/recommendation-outcome-attribution`  
**Base:** `c8526d96ec66ea4e851ecd37264e0af0316a26f8`  
**Scope:** Pure backend projection from the consent-aware event ledger. No UI changes.

## Purpose

The ledger stores exposures and interactions, but evaluation and model-learning workflows need a safe, deterministic join between an exact impression and later actions. A missing interaction must never become a negative label.

## Changes

- Add `buildRecommendationOutcomeAttribution` as a pure projection over the existing ledger.
- Join interactions only through their exact `impressionId`; standalone library interactions remain outside exposure attribution.
- Preserve chronological event records and calculate time-to-first-interaction.
- Emit separate engagement signals (open/save/start/progress/complete/rewatch/drop), explicit preference signals (like/dislike/mixed), declared-scale ratings, reason-coded friction, not-now and already-seen.
- Keep ratings unclassified until a rating policy is explicitly defined; preserve reason codes and feature context.
- No-interaction exposures remain unlabelled with null explicit preference. Drop, not-now and already-seen do not become dislike.
- Exclude retracted interactions and retracted impressions.
- Return no attribution when learning consent is inactive.
- Add deterministic tests for joins, no-interaction semantics, explicit preference, mixed feedback, standalone events, retractions, consent withdrawal and chronology.

## Boundaries

- No probability or satisfaction prediction.
- No training-label generation or ranking calibration.
- No UI lifecycle integration, provider changes, paid inference or UI edits.

## Validation

Library CI passed: 266 tests across 38 suites, 0 failures. The quality workflow's artwork-analysis and layout-selector checks passed. Application typecheck then failed only on the existing, untouched UI mismatch at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` versus the approved-artwork shape); the build was skipped after that failure. No errors were reported in the new attribution module or its tests.
