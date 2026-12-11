# Preference feature retrieval checkpoint — 2026-12-12

## Scope boundary

Backend recommendation logic and tests only. No UI pages, routes, components, styles, artwork, artwork-analysis or visual-layout files changed.

## Added

- `lib/preference-feature-retrieval.ts`
- `lib/preference-feature-retrieval.test.ts`

## Retrieval behaviour

- Reuses the existing `LocalAnimeIndex` as the single deterministic provider-neutral inverted index; preference retrieval does not create a second feature store.
- The shared index stores only scaled/boolean observations above configurable confidence and coverage floors, and excludes uncalibrated synopsis/derived rules. Categorical observations are not indexed until feature-specific matching semantics exist.
- Multiple observations for one item/feature are consolidated by the shared index; sources are not counted as independent votes.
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


## Index consolidation correction

The repository already contained `LocalAnimeIndex`, which owns feature, BM25 lexical, item-neighbour and relationship-graph indexes. The first implementation accidentally created a parallel feature index. This checkpoint records the correction: preference-aware retrieval now delegates to `LocalAnimeIndex.searchByPreferenceProfile`. The compatibility factory in `preference-feature-retrieval.ts` only constructs the canonical index; it does not own or duplicate postings. This keeps one source of truth for local retrieval.


## Consolidation merge and validation result

- The original standalone index was removed as a duplicate. Preference-aware retrieval now lives in the canonical `LocalAnimeIndex.searchByPreferenceProfile`; the compatibility module delegates to it.
- The shared index has an explicit eligible-source allowlist (provider tags, structured metadata, human annotations by default) and preserves selected feature evidence references.
- Aggregate validation accepts fractional positive/negative support because time decay makes these values fractional, while event counts remain non-negative integers.
- PR #21 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/21
- Squash merge commit: `9ca8f4dde460be36e8bbbb1bf169e851a48cb7de`.
- Dedicated library workflow passed: **92 tests passed, 0 failed**, across eleven suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48891942420).
- Quality workflow passed artwork-analysis and layout-selector tests, then failed at the known pre-existing typecheck error in untouched `app/anime/[id]/page.tsx`. Build was skipped. No UI files changed.
- Two earlier PRs (#18 and #19) contained stale iterations of this consolidation and were closed after #21 merged.


## Inverted-posting performance checkpoint — 2026-12-12

- `LocalAnimeIndex` now maintains a feature-to-canonical-ID posting map alongside the per-item feature evidence map.
- Existing feature-target search and new preference-profile retrieval use the postings to obtain the union of candidate IDs, rather than scanning every indexed item for each requested feature.
- Per-item feature evidence remains available for downstream scoring, explanations and source attribution.
- Posting sets are built from the same validated, trusted-source-filtered feature projection, so search and explanation evidence cannot diverge.
- This is an algorithmic complexity improvement; no latency benchmark is claimed yet. A catalogue-scale benchmark is still required before setting performance targets.


## Shared posting implementation detail

- The index now exposes `getFeaturePostings(feature)` and read-only diagnostics.
- Each item/feature posting keeps the strongest eligible observation for matching while retaining all eligible source references and observation count for provenance. Source count is not used to inflate confidence or ranking.
- Feature target and preference-profile retrieval both use the same inverted posting sets.
- Process correction: the initial inverted-posting checkpoint append was accidentally committed directly to `main` instead of this feature branch. The implementation itself is on the short-lived feature branch and will be merged through PR. Future checkpoint edits must explicitly target the feature branch.


## Inverted posting merge and validation result

- PR #23 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/23
- Squash merge commit: `a8f2a276c0ec9928fab96f87fe9c30c847faa71c`.
- The local index now exposes `getFeaturePostings(feature)` and diagnostics; the posting projection retains all eligible source refs and observation count, while choosing the strongest observation for numeric matching.
- Both ordinary feature-target retrieval and preference-profile retrieval use the same feature-to-item posting map.
- Dedicated library workflow passed: **93 tests passed, 0 failed**, across eleven suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48892520929).
- Quality workflow passed artwork analysis and layout selector tests, then failed at the known existing application typecheck error in untouched `app/anime/[id]/page.tsx`. No UI files changed.
