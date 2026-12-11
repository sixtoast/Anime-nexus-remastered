# Preference feature index provenance checkpoint — 2026-12-12

## Scope boundary

Backend only. No UI routes, pages, components, styles, artwork, artwork-analysis or visual-layout files changed.

## Corrections

- The preference feature inverted index now has an explicit eligible-source policy. By default it accepts provider tags, structured metadata and human annotations; synopsis-rule and derived-rule heuristics are excluded even if their formulaic confidence is high.
- Each posting retains its exact source references. Retrieved candidates now carry the feature evidence references that produced their inclusion.
- Aggregate-window validation now checks non-negative integer event counts, non-negative fractional positive/negative support, confidence/balance bounds and valid timestamps.
- Fractional support values are expected because the evidence aggregator applies confidence and time decay.

## Tests

- High-confidence synopsis heuristics are excluded from index postings.
- Retrieved candidates retain source references.
- Fractional decayed support is accepted.
- Invalid aggregate counts are rejected.

## Integration note

The preference feature index remains a separate inverted-index projection from `LocalAnimeIndex`. Both are provider-neutral, but they currently duplicate some feature-indexing work. Consolidate the index views before adding a full multi-channel candidate orchestration service.

## Validation

Dedicated library test workflow must pass before merge. Whole-app typecheck remains blocked by the known type mismatch in the untouched anime detail UI.


## Merge and validation result

- PR #20 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/20
- Squash merge commit: `4bfaf966e58f8ebcede747125b99bda52492b19c`.
- Dedicated library workflow passed: **93 tests passed, 0 failed**, across eleven suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48891484701).
- Quality workflow passed Python artwork-analysis and visual-layout tests, then failed at the known type error in untouched anime detail UI; build was skipped.
- The branch was zero commits behind main at merge. No UI files changed.
