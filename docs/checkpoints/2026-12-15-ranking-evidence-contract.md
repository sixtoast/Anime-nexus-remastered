# Ranking evidence contract checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/ranking-evidence-contract`  
**Scope:** Backend-only ranking evidence assembly. No UI changes.

## Why this step

The recommendation specification requires stable, recent, session and multi-interest preference signals to remain distinct until calibration. It also requires explicit request intent to guide the current request without overwriting durable taste. Human-labelled benchmark evidence is not yet available, so choosing final ranking weights or claiming calibrated probabilities would be premature.

## Changes

- Add `lib/recommendation-ranking-evidence.ts`.
- Preserve stable, recent, session and per-cluster match results as separate evidence.
- Project explicit feature targets into per-feature fit, confidence, coverage, disagreement and source references.
- Keep missing feature evidence as `null` fit with zero coverage; do not fabricate a neutral value.
- Reject candidate-ID mismatches, duplicate targets and non-canonical generation timestamps.
- Deliberately produce no aggregate score, final order, satisfaction prediction or completion prediction.

## Validation

Added focused tests for intent/taste separation, missing evidence, avoided-feature direction, canonical candidate identity, duplicate targets and timestamp validation. CI results are pending.

## Boundaries

No ranking weights were calibrated. No retrieval, eligibility, UI, artwork, provider or paid-service code was changed. This is an evidence contract, not a production ranker or a claim of recommendation quality.

## Next

Once the offline benchmark can be run and human relevance judgements are compiled, define a calibrated score-composition policy and compare it against baselines. Until then, keep score components separate.
