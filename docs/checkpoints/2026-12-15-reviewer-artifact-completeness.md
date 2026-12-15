# Reviewer artefact completeness checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/reviewer-artifact-completeness` (merged; reset to `main`)  
**Base:** `main` after PR #83  
**PR:** #84 — Include annotation templates in benchmark reviewer artefacts  
**Merge commit:** `c8f42c367f6e78034babd1ce7deb299f11b17a4d`  
**Scope:** Manual benchmark workflow artifact hand-off only. No UI or recommendation logic changes.

## Audit finding

The manual offline benchmark workflow uploaded the frozen catalogue, prepared run file, aggregate manifest and blinded `reviewer-pool.json` files. It omitted the corresponding `annotation-template.json` files, even though the annotation protocol requires two independent ratings per candidate and the template is the structured starting point for those ratings. Reviewers could inspect candidates but did not receive the structured annotation file needed to return labels.

## Changes

- Include each query's `annotation-template.json` alongside its blinded `reviewer-pool.json` in the shareable artifact.
- Keep private provenance sidecars, retrieval scores and channel diagnostics excluded.
- Update the artifact README to identify both file types and explain that each reviewer must receive a separate template copy, with ratings kept independent until both reviews are complete.
- Explain that the independent reviews and any required adjudication are combined into the completed annotation file described in the annotation protocol.

## Validation and merge

- GitHub Actions library suite: **302 passed, 41 suites, 0 failures**.
- Artwork analysis and artwork layout-selector checks passed.
- Application typecheck still fails only at the pre-existing unrelated `app/anime/[id]/page.tsx:83` ArtworkResolution mismatch; build skipped after typecheck failed. No UI files were changed.
- PR #84 merged by squash as `c8f42c367f6e78034babd1ce7deb299f11b17a4d`.
- Feature branch reset to the merge commit and compared with `main`: **0 ahead / 0 behind**.
- No workflow dispatch or live AniList export was performed.

## Next step

Manually dispatch the offline recommendation benchmark workflow with the default 10 pages per slice, download the seven-day artifact, and organise two independent reviewers plus adjudication for disagreements. Then compile the completed labels and run candidate-recall and graded ranking evaluation. No ranking-weight changes until measured labels exist.
