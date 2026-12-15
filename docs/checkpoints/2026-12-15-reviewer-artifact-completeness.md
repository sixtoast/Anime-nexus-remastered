# Reviewer artefact completeness checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/reviewer-artifact-completeness`  
**Base:** `main` after PR #83  
**Scope:** Manual benchmark workflow artifact hand-off only. No UI or recommendation logic changes.

## Audit finding

The manual offline benchmark workflow uploaded the frozen catalogue, prepared run file, aggregate manifest and blinded `reviewer-pool.json` files. It omitted the corresponding `annotation-template.json` files, even though the annotation protocol requires two independent ratings per candidate and the template is the structured starting point for those ratings. Reviewers could inspect candidates but did not receive the structured annotation file needed to return labels.

## Changes

- Include each query's `annotation-template.json` alongside its blinded `reviewer-pool.json` in the shareable artifact.
- Keep private provenance sidecars, retrieval scores and channel diagnostics excluded.
- Update the artifact README to identify both file types and explain that each reviewer must receive a separate template copy, with ratings kept independent until both reviews are complete.
- Explain that the independent reviews and any required adjudication are combined into the completed annotation file described in the annotation protocol.

## Validation

- GitHub Actions checks pending.
- No workflow dispatch or live AniList export was performed.
- No ranking weights, production catalogue, UI or paid services changed.

## Next step

Validate the workflow change and merge it. Then manually dispatch the offline recommendation benchmark workflow, download the seven-day artifact, and organise two independent reviewers plus adjudication for disagreements.
