# Evidence-aware recommendation list optimiser checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/diversity-list-optimiser`  
**Scope:** Deterministic backend list selection after relevance estimation. No final ranker or UI changes.

## Changes

- Add `lib/recommendation-list-optimiser.ts`.
- Implement deterministic greedy maximal marginal relevance (MMR) selection over caller-supplied normalised relevance scores.
- Require an explicit, versioned policy. There is deliberately no default diversity weight or calibrated ranking parameter.
- Preserve each candidate's original relevance score and report its diversity penalty and selection score separately.
- Calculate candidate similarity only from shared, eligible feature observations using confidence and coverage as weights.
- Return unknown similarity when too few comparable features exist. Missing evidence receives no diversity bonus and no fabricated neutral feature vector.
- Deduplicate by canonical anime identity with deterministic tie-breaking.
- Enforce optional franchise caps using graph-connected candidate relationships. Only confident, non-conflicting sequel, prequel, parent, side-story, spin-off and same-franchise edges contribute. Shared-universe, low-confidence and conflicting edges are excluded.
- Keep franchise caps configurable; callers can disable them for watch-order/franchise-next tasks.
- Apply an explicit minimum relevance floor and return diagnostics for duplicates, below-floor candidates, franchise-cap rejections and unselected candidates.
- Add tests for MMR diversity, franchise caps, missing evidence, duplicate identity, deterministic tie-breaking and policy validation.

## Deliberate boundaries

- This module does not create relevance scores, blend stable/recent/session preference horizons, predict satisfaction or calibrate weights.
- Diversity policy values must be supplied by a caller and later evaluated against human relevance judgements. The current defaults in tests are fixtures only.
- No benchmark-quality claims are made. The offline benchmark still requires a fresh run after the AniList retry-resilience merge and blinded human annotations.
- No UI, cloud services, paid AI inference or production ranker activation.
