# Reviewer agreement metrics checkpoint — 2026-12-13

## Purpose

The benchmark's two-reviewer protocol needs a way to distinguish retrieval failures from inconsistent human labels. Agreement must be measured before adjudication, not hidden by the final compiled labels.

## Change in PR #53

- Added `lib/recommendation-benchmark-agreement.ts`.
- Reports full/partial/unreviewed candidate coverage.
- Reports exact relevance-score agreement and quadratic-weighted Cohen's kappa for ordinal scores 0–3.
- Reports exact hard-constraint agreement and unweighted Cohen's kappa for nominal pass/fail/unknown labels.
- Excludes adjudicated decisions from agreement metrics.
- Added `benchmark:annotations:agreement` CLI command.
- Added a documented reviewer rubric, constraint handling and adjudication protocol in `docs/RECOMMENDATION_BENCHMARK_REVIEW_PROTOCOL.md`.
- Added unit coverage for coverage, agreement, undefined kappa and duplicate reviewer identity.

## Validation

- PR #53: https://github.com/sixtoast/Anime-nexus-remustered/pull/53
- Domain/library tests: **189 passed, 0 failed**, across 29 suites.
- Artwork analysis and layout-selector checks passed.
- Type-check remains blocked by the same pre-existing error in untouched `app/anime/[id]/page.tsx:83` (`ArtworkResolution` union is not narrowed to the approved variant). Build skipped.
- No UI files changed.

## Interpretation guardrails

- Agreement is annotation quality control, not recommendation quality.
- Kappa can be undefined with degenerate category distributions; report null and inspect exact agreement/prevalence.
- No retrieval weights or ranking behaviour are changed by this work.
