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
