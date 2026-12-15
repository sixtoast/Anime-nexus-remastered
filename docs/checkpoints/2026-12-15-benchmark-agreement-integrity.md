# Benchmark reviewer-agreement integrity checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/benchmark-agreement-integrity`  
**Pull request:** #77  
**Base:** `main` at `3e15682865a56ae3b4472d16ab948bb6e06f8c78`  
**Scope:** Backend benchmark annotation integrity. No UI changes.

## Problem found

The reviewer-agreement evaluator iterated over declared candidate pools but did not verify that every supplied rating belonged to one of those pools. An orphan rating could therefore be silently ignored while the report still looked valid. Duplicate candidate IDs or duplicate query pools could also inflate coverage counts when the evaluator was called directly rather than through the CLI validator.

## Changes

- Validate non-empty benchmark and catalogue snapshot IDs.
- Require unique query pools and preserve the blind-review marker.
- Reject duplicate candidate IDs within a pool.
- Reject ratings outside declared query/candidate pools.
- Enforce at most two initial ratings per candidate and distinct reviewer identities.
- Add regression tests for orphan ratings and malformed pool declarations.

## Validation status

- GitHub PR #77 created and reports mergeable.
- GitHub Actions workflow runs were not returned for the PR head SHA through the connected GitHub integration.
- The combined commit status currently reports a Vercel failure associated with the repository's existing build-rate limit.
- Tests have been added but have **not** been executed in CI during this checkpoint. Do not mark this change as verified or merge until the repository test workflow runs successfully.
- Existing unrelated application typecheck failure at `app/anime/[id]/page.tsx:83` remains outside scope.

## Next step

Run the repository's library test suite and typecheck for the PR head. If the checks pass, merge PR #77 and reset the feature branch to `main`, then proceed to frozen-catalogue benchmark execution and human annotation.
