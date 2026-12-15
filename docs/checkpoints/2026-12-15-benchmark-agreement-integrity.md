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
- GitHub Actions Domain and library tests completed successfully: **285 tests, 40 suites, 0 failures**.
- The quality workflow completed artwork analysis and layout-selector tests successfully.
- Application typecheck failed only at the pre-existing, out-of-scope `app/anime/[id]/page.tsx:83` artwork union mismatch. The application build was skipped as a consequence.
- The Vercel status also reports the repository's existing build-rate limit; this is separate from the successful library test job.
- PR #77 was merged by squash as `b88b3b00f80a19ec0ddb33e6f044af2d1dfef3c8`.
- Existing unrelated application typecheck failure at `app/anime/[id]/page.tsx:83` remains outside scope.

## Branch hygiene

After merge, `backend/benchmark-agreement-integrity` was reset to main and verified identical: 0 commits ahead, 0 behind.

## Next step

Proceed to benchmark dataset readiness: audit catalogue snapshot ingestion, provenance, deduplication, query coverage, and reviewer-pool reproducibility before attempting the frozen-catalogue run. Do not tune ranking weights until human labels are available.
