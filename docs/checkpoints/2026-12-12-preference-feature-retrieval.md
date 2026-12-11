# Preference feature retrieval checkpoint — 2026-12-12

## Scope boundary

Backend recommendation logic and tests only. No UI pages, routes, components, styles, artwork, artwork-analysis or visual-layout files changed.

## Added

- `lib/preference-feature-retrieval.ts`
- `lib/preference-feature-retrieval.test.ts`

## Retrieval behaviour

- Builds a deterministic inverted index from validated provider-neutral item profiles.
- Indexes only scaled/boolean observations above configurable confidence and coverage floors. Categorical observations are not indexed until feature-specific matching semantics exist.
- Multiple observations for one item/feature produce one posting; coverage is the maximum observed coverage and confidence is coverage-weighted. Sources are not counted as independent votes.
- Candidate retrieval unions item IDs from positive preference channels: overlapping taste clusters, stable/recent/session positive aggregate dimensions, and explicit positive request targets.
- Each candidate retains matched features and channel attribution for downstream diagnostics.
- Duplicate candidates are deduplicated by canonical ID.
- Candidate output order is canonical-ID order. No ranking score is fabricated at retrieval time.
- Retrieval reports query dimensions, channel count, index size, posting count and truncation.
- Aggregate windows and profile inputs are validated.

## Deliberate limitations

- This is a content-feature retrieval channel, not the complete candidate-generation system.
- No lexical, graph, item-neighbour, editorial or long-tail channels yet.
- No candidate ranking, global weights, UI integration or provider I/O.
- Confidence/coverage thresholds are provisional and require evaluation.

## Validation

Dedicated library tests must pass before merge. Full application typecheck remains separately blocked by the known ArtworkResolution type mismatch in the untouched anime detail UI.


## Merge and validation result

- PR #15 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/15
- Squash merge commit: `186a4df6b7a449a4fb51b349894efbfc5ec7b659`.
- Dedicated library workflow passed: **82 tests passed, 0 failed**, across ten suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48890691168).
- Quality workflow passed artwork-analysis and layout-selector tests, then failed at the known pre-existing typecheck error in untouched `app/anime/[id]/page.tsx`. Build was skipped. No UI files changed.
- One initial test failure was caused by a fixture reusing a canonical ID for two different profiles; the fixture was corrected to use a unique ID, and the rerun passed.
- The branch was one commit behind main when merged; GitHub reported it mergeable and accepted the squash merge.
