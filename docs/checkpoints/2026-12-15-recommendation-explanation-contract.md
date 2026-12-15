# Deterministic recommendation explanation contract checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/recommendation-explanation-contract`  
**Scope:** Structured backend explanation reasons. No prose generation or UI changes.

## Changes

- Add explicit `direction: prefer | avoid` to matched feature evidence so downstream explanations can distinguish desired features from avoidances.
- Add `lib/recommendation-explanation.ts`.
- Convert explicit intent matches, stable/recent/session preference matches and taste-cluster matches into typed reason records.
- Preserve candidate source references and preference source-event IDs on every reason.
- Include cluster identity, label and supporting-item count for cluster reasons.
- Keep unknown explicit-intent evidence in a separate `unknowns` collection; never convert it into a match.
- Require an explicit, versioned explanation policy with separate thresholds for fit, candidate confidence, candidate coverage and preference coverage.
- Allow callers to choose time horizons, include/exclude clusters and explicit intent, and cap returned reasons.
- Emit caveat codes for abstention, low stable preference coverage, unknown explicit targets and absence of supported reasons.
- Sort reasons deterministically: request intent, cluster, stable, recent, session; then fit, preference weight and feature.
- Add tests for provenance, unknown evidence, thresholds, horizon selection, reason limits, caveats and policy validation.

## Boundaries

- The module emits structured reason codes and evidence references, not user-facing prose.
- It does not create a final rank score, predict enjoyment/completion or assert that a user will like an anime.
- Explanation thresholds are explicit policy values and are not ranking weights.
- No UI, paid AI inference, cloud sync or ranking calibration changes.
