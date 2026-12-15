# Recommendation outcome evaluation service adapter checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/outcome-evaluation-service-adapter`  
**Base:** `1be33bcb897b555b098c96a7c758d8a4235f3fb6`  
**Scope:** Connect the descriptive evaluator to the revision-verified feedback-service read model. Backend only; no UI changes.

## Changes

- Add `evaluateRecommendationOutcomesFromService` accepting the feedback-service attribution reader contract.
- Return the exact source ledger revision alongside the report.
- If the service returns null attribution after sustained concurrent writes, return `revision-unverified` with no report.
- Validate snapshot revision values before evaluation.
- Preserve the existing file-based CLI for deliberate local export analysis.
- Add tests for verified snapshots, fail-closed concurrent-write outcomes and invalid revisions.
- Update the recommendation and benchmark documentation.

## Boundaries

- No raw ledger export is required for in-process evaluation.
- No stale attribution is evaluated when revision verification fails.
- No causal claims, cross-user inference, satisfaction prediction or ranking-weight calibration.
- No UI changes, paid inference or production rollout.

## Validation

Pending CI after commit.
