# Recommendation benchmark annotation contract — 2026-12-13

## Scope

Backend-only benchmark protocol, schema and validation. No UI, routes, components, styling, artwork or visual-layout code changed.

## Added

- `lib/recommendation-benchmark-annotations.ts`
- `lib/recommendation-benchmark-annotations.test.ts`
- `docs/RECOMMENDATION_BENCHMARK_ANNOTATION_PROTOCOL.md`
- `data/benchmarks/annotations/.gitkeep`

## Contract

- Queries are tied to the exact catalogue snapshot and as-of date.
- Every query has one candidate pool with benchmark-local IDs.
- The reviewer-facing annotation file contains no retrieval source/channel, rank or popularity metadata.
- Pooling provenance is represented as a separate restricted sidecar type.
- Every pooled candidate requires two independent reviewer ratings before compilation.
- Disagreement on relevance score or hard-constraint fit requires a third-party adjudication.
- Relevance score is ordinal (0–3); it is never averaged.
- A candidate enters the positive set only when the final score is at least 2 and hard-constraint fit is `pass`.
- Unknown hard-constraint fit is reported separately, never converted into a positive or negative label.
- The compiler emits per-query positive benchmark-local IDs and counts for reviewed, unresolved, ineligible and non-relevant candidates.

## Privacy and leakage

- Reviewer identifiers must be opaque codes, not names or account identifiers.
- Rationale text is optional and length-limited.
- Query as-of date must match the frozen catalogue snapshot.
- No real user history is imported by this contract.
- Annotation JSON files remain local and are ignored by Git.

## Limitations

This contract does not create labels. It only validates and compiles labels after humans have reviewed the pooled candidates. The AniList catalogue sample is not representative, and pooled recall is not exhaustive ground truth.

## Validation

Pending CI. No human relevance labels were fabricated and no live catalogue data was used.

## Validation result

- PR #29: https://github.com/sixtoast/Anime-nexus-remustered/pull/29
- Dedicated domain/library workflow: **117 tests passed, 0 failed**, across fifteen suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No UI files changed.


## Strict review-count correction

The completed annotation gate now requires exactly two independent initial ratings per pooled candidate. A third, independent adjudicator is required only when the initial score or hard-constraint decision differs, and the adjudication timestamp must follow both initial reviews. Extra initial ratings and unnecessary/early adjudications are rejected.


## Validation result

- PR #39: https://github.com/sixtoast/Anime-nexus-remustered/pull/39
- Dedicated domain/library workflow: **160 tests passed, 0 failed**, across twenty-three suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the pre-existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No UI files changed.


## Local annotation compiler

Added `scripts/compile-recommendation-benchmark-annotations.ts` and `benchmark:annotations:compile`. The CLI accepts only a frozen catalogue snapshot and reviewer annotation file from the local ignored data directories, rejects private provenance sidecars, enforces the complete two-reviewer/adjudication gate and chronological compilation, and writes non-overwriting compiled relevance labels locally.


## Annotation compiler validation result

- PR #40: https://github.com/sixtoast/Anime-nexus-remustered/pull/40
- Dedicated domain/library workflow: **162 tests passed, 0 failed**, across twenty-four suites. This includes an end-to-end test that compiles a completed two-reviewer annotation file against a temporary frozen snapshot.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the pre-existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No UI files changed and no live provider requests were made.
