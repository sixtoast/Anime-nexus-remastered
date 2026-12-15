# Preference retrieval breadth checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/preference-retrieval-breadth`  
**Base:** `8cb1af7936698f9e59615cbedbb4596f513ed724`  
**Scope:** Backend candidate retrieval only. No UI changes.

## Problem

The bounded preference-profile retrieval union previously sorted every candidate by canonical ID before applying its limit. When the candidate union exceeded the limit, the selected pool could therefore depend on identifier ordering rather than how many distinct positive preference dimensions a candidate matched. A candidate matching several simultaneous interests could be excluded while a narrower candidate was admitted solely because its ID sorted earlier.

## Change

- Keep the preference-profile retrieval output score-free; do not blend feature values, confidence values or retrieval-channel scores.
- Before truncation, order candidates by descending count of distinct matched positive preference features.
- Use matched channel count as a secondary breadth signal.
- Use canonical ID as the deterministic final tie-breaker.
- Preserve complete matched-feature/channel provenance for every admitted candidate.
- Add a regression test where the lexically first candidate matches only one feature but a later candidate matches two; with a pool limit of one, the broader candidate must be admitted.
- Document this as a retrieval-capacity policy, not a relevance ranker or production weight change.

## Boundaries

- No production ranking weights were introduced or calibrated.
- No benchmark labels or live user data were used.
- No UI, provider, storage, feedback, or paid inference code was changed.
- This improves bounded-pool admission under multi-interest profiles; it does not establish that the resulting recommendations are more relevant. Human-labelled candidate-recall evaluation remains required.

## Validation

The first PR CI run exposed an existing compatibility test that still asserted canonical-ID-only ordering. The delegated compatibility API uses the same canonical local-index implementation, so its expectation was updated to assert breadth-first ordering and matched-channel provenance. A second CI run is pending after that test correction. The new bounded-pool regression test passed in the first run; the full suite was 305 passed / 1 failed, with the sole failure being that stale expectation.
