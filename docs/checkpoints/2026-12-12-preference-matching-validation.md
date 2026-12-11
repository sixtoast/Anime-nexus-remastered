# Preference matching validation correction — 2026-12-12

## Scope boundary

Backend recommendation logic and tests only. No UI pages, routes, components, styles, artwork, artwork-analysis or visual-layout code changed.

## Corrections

1. Aggregate positive/negative support values are decayed, confidence-weighted magnitudes and can legitimately be fractional. The matcher previously validated them as integers. It now validates them as finite, non-negative numbers while keeping evidence and distinct-item counts integer-only.
2. Candidate matching previously admitted synopsis-rule and derived-rule feature interpretations regardless of their heuristic provenance. It now abstains from those sources by default, consistent with the cluster and local-index policies.

## Tests

- Fractional support values from evidence decay are accepted.
- Synopsis-rule features are excluded from comparable candidate features even when their heuristic confidence is high.
- Existing matching outputs continue to keep fit, coverage, candidate confidence, preference confidence and source disagreement separate.

## Validation

Dedicated library test workflow must pass before merge. The full application typecheck remains blocked by the known ArtworkResolution mismatch in untouched anime detail UI.


## Merge and validation result

- PR #17 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/17
- Squash merge commit: `726f9db47ef102f05952d703913cf1eb6d1a1ca3`.
- Dedicated library workflow passed: **91 tests passed, 0 failed**, across eleven suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48891089416).
- Quality workflow passed artwork-analysis and visual-layout tests, then failed at the known TypeScript mismatch in untouched `app/anime/[id]/page.tsx`; build was skipped.
- PR was zero commits behind main and merged promptly. No UI files changed.
