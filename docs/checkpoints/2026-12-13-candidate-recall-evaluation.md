# Candidate-recall evaluation harness — 2026-12-13

## Scope boundary

Backend evaluation utilities and tests only. No UI routes, pages, components, styles, artwork or visual-layout code changed.

## Added

- `lib/candidate-recall-evaluation.ts`
- `lib/candidate-recall-evaluation.test.ts`

## Evaluation contract

The evaluator consumes a frozen benchmark input with:
- a stable benchmark ID and catalogue snapshot ID;
- the exact catalogue item count for that snapshot;
- unique query IDs;
- binary human relevance labels expressed as canonical anime IDs;
- the candidate retrieval result for each query;
- optional explicitly assigned slice labels.

It reports:
- set-based overall candidate recall;
- recall by retrieval task and declared slice;
- per-channel relevant reach and exclusive relevant contribution;
- pairwise channel candidate-set Jaccard overlap, accumulated within each query so the same ID in different queries is not miscounted as overlap;
- channel returned, quota-dropped and globally dropped counts;
- unique catalogue reach and benchmark-wide catalogue coverage.

## Important measurement safeguards

- `retrievalOrder` is admission order, not a relevance rank. The evaluator intentionally refuses cutoff metrics such as Recall@K and MRR until a separately validated ranked result exists.
- Quota/global dropped counts are operational diagnostics. They are not described as lost-relevance counts because the current retrieval contract does not retain the identities of dropped candidates.
- Catalogue coverage is measured across the benchmark-wide union of retrieved canonical IDs divided by the frozen catalogue size. It is not a per-query unique-ID count.
- Slice labels are supplied by the benchmark author; the evaluator does not infer cold-start, sparse-profile or multi-interest status from missing fields.
- The harness does not ship invented anime relevance labels. Existing synthetic retrieval fixtures remain software regression tests, not evidence of recommendation quality.

## Current limitation / next data requirement

No verified human-labelled relevance benchmark or frozen production catalogue snapshot is currently present in the repository. Therefore this change supplies reusable measurement machinery and contract tests only; it does not claim a candidate-recall score or validate the provisional channel quotas.

Before using the evaluator to tune quotas, create a versioned benchmark with documented query intent, candidate pool, human relevance rubric, independent review where practical, catalogue snapshot provenance and an as-of timestamp. Keep benchmark judgements separate from training/profile evidence.

## Validation

Run the dedicated library test workflow. The known application typecheck issue in the untouched anime detail UI remains outside this change.

## Validation result

- PR #27: https://github.com/sixtoast/Anime-nexus-remustered/pull/27
- Dedicated library workflow: **104 tests passed, 0 failed**, across thirteen suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check now reports only the existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx`; the additional backend retrieval type errors were corrected in this branch. Build was skipped after type-check failed.
- No UI files changed.


## Channel-stage audit extension

The evaluator now distinguishes pre-quota channel recall, post-quota channel recall and final recall after global admission. It measures relevant items lost at the channel quota and global cap separately, and reports when a bounded channel scan may be incomplete. Channel overlap and exclusive contribution use pre-quota sets. See `docs/RETRIEVAL_CHANNEL_AUDIT.md`.
