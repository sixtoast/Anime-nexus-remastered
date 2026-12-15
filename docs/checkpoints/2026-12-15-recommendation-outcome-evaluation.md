# Recommendation outcome evaluation checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/recommendation-outcome-evaluation`  
**Base:** `11cbf4d39f86ed20b5af83c3b0cf5f346796ada0` (rebased after graded-ranking evaluation merged)  
**Scope:** Consent-gated descriptive outcome evaluation. Backend only; no UI changes.

## Purpose

The consent-aware ledger now links observed behaviour to exact recommendation impressions. This step turns those attributed events into reproducible descriptive reports without conflating behavioural outcomes with human relevance judgements.

## Changes

- Add `evaluateRecommendationOutcomes`, a pure evaluator over the attribution contract.
- Report exposure and interaction denominators separately.
- Keep open/save/start/progress/completion/drop, explicit like/dislike/mixed, ratings and reason codes distinct.
- Report completion-after-start separately from overall completion.
- Calculate median time-to-first-interaction without treating non-interaction as a negative label.
- Segment descriptively by task, engine version, displayed position and retrieval source.
- Enforce a configurable minimum exposure floor (default 20); rates, medians and reason breakdowns are withheld for smaller groups.
- Add a local CLI that validates feedback-service ledger exports and writes a restrictive, non-overwriting report.
- Ignore the personal export/report directory in Git.
- Document that behavioural outcomes are observational and separate from blinded human relevance labels.

## Deliberate boundaries

- No inference that completion means satisfaction.
- No conversion of silence, drop, not-now, already-seen or ratings into like/dislike.
- No averaging ratings across declared scales.
- No cross-user cohort or population-level claims; the current ledger has no actor/cohort identity.
- No causal lift, ranking calibration, model training, production data in offline reviewer packets, paid inference or UI changes.

## Validation

Library CI passed: 278 tests across 40 suites, 0 failures. The quality workflow's artwork-analysis and layout-selector checks passed. Application typecheck then failed only on the existing, untouched UI mismatch at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` versus the approved-artwork shape); the build was skipped after that failure. No outcome-evaluator, CLI or other backend errors were reported. No UI files changed.
