# Multi-channel candidate retrieval checkpoint — 2026-12-12

## Scope boundary

Backend recommendation service and tests only. No UI routes, pages, components, styles, artwork, artwork-analysis or visual-layout code changed.

## Added

- `lib/recommendation-retrieval.ts`
- `lib/recommendation-retrieval.test.ts`

## Orchestration contract

- Combines candidates from preference-profile channels, explicit feature targets, item-neighbour similarity, local BM25 lexical search and relationship-graph retrieval.
- Task modes select relevant channels: franchise-next uses franchise relation types; title-similarity tasks use item neighbours and graph relations; mood can use preferences, explicit feature targets and lexical terms.
- Candidate IDs are deduplicated canonically. Each candidate retains its channel contributions and evidence references.
- Channel-specific scores are preserved only within their source channel. They are never summed or compared across channels.
- Per-channel quotas and a global candidate cap are independent of relevance weights.
- Deterministic round-robin admission prevents the first channel from filling the entire pool. Admission order is explicitly not a relevance rank.
- Diagnostics report channel counts, quota overflow, global truncation and duplicate channel contributions.
- This stage does not apply hard eligibility filters, final ranking, list optimisation or availability checks.

## Provisional limits

- Default candidate pool cap: 300.
- Channel quotas: preference 180; explicit feature 120; item-neighbour 100; lexical 100; graph 100.
- These are operational caps, not calibrated scoring weights. They require candidate-recall evaluation.

## Validation

Dedicated library tests must pass before merge. Full application typecheck remains separately blocked by the known ArtworkResolution mismatch in the untouched anime detail UI.


## Merge and validation result

- PR #25 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/25
- Squash merge commit: `4f7eb4028dd1ab922c6a618d01ded865beab0371`.
- Dedicated library workflow passed: **99 tests passed, 0 failed**, across twelve suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48893217466).
- Quality workflow passed artwork-analysis and layout-selector tests, then failed at the existing TypeScript error in untouched `app/anime/[id]/page.tsx`. Build was skipped. No UI files changed.
