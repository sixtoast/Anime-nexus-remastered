# Graded ranking evaluation checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/graded-ranking-evaluation`  
**Base:** `c8526d96ec66ea4e851ecd37264e0af0316a26f8`  
**Scope:** Backend benchmark labels and ranking evaluation. No UI changes.

## Why this step

The annotation compiler previously reduced the 0–3 human relevance rubric to a binary relevant-ID set. That was sufficient for candidate recall but discarded the ordinal evidence needed for graded nDCG and made it impossible to evaluate the ranker separately from final list diversity.

## Changes

- Preserve each pooled candidate's final adjudicated/agreed 0–3 score, hard-constraint fit and adjudication flag in compiled labels as optional additive v1 data.
- Keep the existing binary `relevantCanonicalIds` projection and validate it against the preserved grades.
- Add `evaluateRecommendationRanking` for two tracks:
  - pre-optimisation relevance order from `preOptimisationRank`;
  - final diversified list order from actual selected positions.
- Compute Precision@K, Recall@K, MRR@K and graded nDCG@K with gain (2^score - 1).
- Report judgement coverage, constraint-pass coverage, unjudged candidates, unknown-constraint candidates and hard-ineligible candidates separately.
- Aggregate macro metrics overall, by task and by authored query slice.
- Add a CLI to evaluate private recommendation-run JSON against compiled human labels, writing non-overwriting, permission-restricted output.
- Add tests for metric correctness, raw-rank versus final-list differences, legacy binary-only labels, inconsistent label projections, duplicate positions and queries with no relevant labels.

## Deliberate boundaries

- No labels are invented; synthetic grades exist only in tests.
- No metric is computed for a benchmark without compiled graded human judgements.
- Unjudged candidates are reported separately and receive zero gain only in the metric calculation; they are not converted into negative labels.
- This does not calibrate ranking weights or make a production-quality claim.
- No UI, paid inference, provider calls or external network access.

## Validation

Library CI passed: 270 tests across 39 suites, 0 failures. The quality workflow's artwork-analysis and layout-selector checks passed. Application typecheck failed only on the pre-existing, untouched UI mismatch at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` versus the approved-artwork shape); the build was skipped after that failure. No new ranking-evaluation or annotation-compiler type errors remained.
