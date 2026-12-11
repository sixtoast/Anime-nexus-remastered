# Multi-interest taste cluster checkpoint — 2026-12-12

## Scope boundary

Backend recommendation logic and tests only. No UI pages, routes, components, styles, artwork, artwork-analysis or visual-layout code changed.

## Added

- `lib/preference-clusters.ts`
- `lib/preference-clusters.test.ts`

## Approach

- Cluster discovery uses only explicit positive likes as item-level seeds. Completion, progress, save, impression, open and rating events do not seed a positive taste cluster.
- A title with explicit negative or reason-coded negative feedback is treated as contested and excluded from positive cluster mining.
- Feature observations are taken from validated item profiles. Only scaled/boolean values from provider tags, structured metadata or human annotation are eligible by default, with adequate configured confidence, coverage and intensity. Uncalibrated synopsis/derived heuristics are excluded. Categorical features abstain until a meaningful feature-specific distance exists.
- Pairwise feature association uses co-occurrence across distinct liked titles and Jaccard overlap. Defaults require at least two shared titles and 0.5 Jaccard.
- Maximal cliques create overlapping clusters. This avoids connected-component over-merging where one shared feature would incorrectly fuse separate interests.
- Every multi-feature cluster must have the minimum number of titles supporting all its features, not merely pairwise intersections.
- Clusters carry support count, pairwise cohesion, per-feature strength, confidence, evidence count and last active timestamp.
- Isolated features remain visible separately rather than being forced into a cluster.
- Duplicate event IDs and duplicate item profiles are rejected; source evidence semantics are revalidated.

## Deliberate limitations

- Thresholds are conservative provisional defaults, not learned or calibrated parameters.
- No cluster is emitted when evidence is sparse; this is intentional abstention.
- No user-facing labels, AI explanations, ranking weights, candidate retrieval, persistence or UI integration.
- Avoidance patterns remain separate from positive interest clusters.

## Validation

Run the dedicated library test workflow and inspect changed-file scope before merge. The full application typecheck remains separately blocked by the known pre-existing type mismatch in untouched anime detail UI.


## Merge and validation result

- Pull request #12 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/12
- Squash merge commit: `10547472becfb948d647062c623485d7e333a47f`.
- Dedicated library workflow passed: **64 tests passed, 0 failed**, across seven suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48889278107).
- The broader quality workflow passed Python artwork-analysis and visual-layout tests, then failed at the same pre-existing TypeScript mismatch in unchanged `app/anime/[id]/page.tsx`; build was skipped.
- PR #12 was zero commits behind main at merge time. No UI files changed.


## Merge and validation result

- PR #12 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/12
- Merge commit: `10547472becfb948d647062c623485d7e333a47f`.
- Dedicated library workflow passed: **64 tests passed, 0 failed**, across seven suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48889278107).
- Quality workflow passed artwork-analysis and layout-selector tests, then failed at application typecheck on the pre-existing ArtworkResolution type mismatch in untouched `app/anime/[id]/page.tsx`. Build was skipped. No UI files changed.
