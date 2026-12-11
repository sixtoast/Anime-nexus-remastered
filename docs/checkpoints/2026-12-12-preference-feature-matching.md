# Candidate preference matching checkpoint — 2026-12-12

## Scope boundary

Backend recommendation logic and tests only. No UI routes, pages, components, styles, artwork, artwork-analysis or visual-layout code changed.

## Added

- `lib/preference-matching.ts`
- `lib/preference-matching.test.ts`

## Matching contract

- Each overlapping taste cluster is matched independently. No global blend across interests is introduced.
- Stable, recent and session aggregate matches are also returned independently. No uncalibrated horizon weights are introduced.
- Cluster matching compares candidate feature intensity with the cluster's representative intensity using bounded absolute distance.
- Aggregate preference matching uses the sign of the directional balance to determine whether high or low candidate feature intensity is preferred.
- Fit, evidence coverage, candidate-side interpretation confidence, preference evidence confidence and source disagreement remain separate outputs.
- Missing features and categorical features abstain rather than receiving neutral defaults.
- Multiple candidate observations are combined by confidence × coverage weighted value. Coverage uses the maximum source coverage, not a sum. Source disagreement is exposed; source count is not treated as independent corroboration.
- Candidate profiles, preference snapshots and aggregate windows are validated before matching.

## Deliberate limitations

- This is a feature-fit component, not a complete ranker.
- No task blending, ranking weights, candidate retrieval, list optimisation, outcome probabilities or UI integration.
- Fit values are similarity measurements, not satisfaction probabilities.
- No threshold calibration has been claimed.

## Validation

Dedicated library tests must pass before merge. Full application typecheck remains separately blocked by the known ArtworkResolution type mismatch in the untouched anime detail UI.


## Merge and validation result

- PR #14 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/14
- Squash merge commit: `34a794ae173abab8715494c9db974f9592022b4b`.
- Dedicated library workflow passed: **75 tests passed, 0 failed**, across nine suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48890117109).
- Quality workflow passed artwork-analysis and layout-selector tests, then failed at the pre-existing application typecheck error in untouched `app/anime/[id]/page.tsx`. Build was skipped. No UI files changed.
- The branch was two commits behind main when merged, but GitHub reported it mergeable and accepted the squash merge. The PR is closed and merged.
- Three floating-point assertions were changed to use numeric tolerances after the first workflow run exposed expected IEEE-754 representation differences. The corrected run passed all tests.
