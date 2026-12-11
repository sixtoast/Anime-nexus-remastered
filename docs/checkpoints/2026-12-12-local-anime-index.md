# Local anime index checkpoint — 2026-12-12

## Scope boundary

Backend only. No UI pages, routes, components, styles, artwork, artwork-analysis or visual-layout files changed.

## Added

- `lib/local-anime-index.ts`
- `lib/local-anime-index.test.ts`

## Index capabilities

- Provider-neutral in-memory index over validated `ItemProfile` records and Nexus canonical IDs.
- Feature retrieval from scaled/boolean interpreted features, with source provenance, confidence and coverage thresholds.
- Excludes synopsis-rule and derived-rule feature guesses from retrieval by default.
- Item-neighbour retrieval uses weighted Jaccard over overlapping known feature dimensions; missing dimensions are not filled with neutral defaults.
- Local lexical retrieval uses a dependency-free BM25 implementation over explicit `title` and `synopsis` facts, with title term weighting and source references.
- Graph retrieval supports direct and reverse relationship lookup, ignores conflicted/low-confidence relations and excludes targets not present in the index.
- Duplicate canonical profiles and invalid limits are rejected; ties are deterministically ordered by canonical ID.

## Important limitation

This is an in-memory query engine, not persistent storage. It must be supplied with validated item profiles from a future repository/index loader. Do not treat a process-local index as durable on serverless deployment. The current AniList adapter is detail-only and still has no persistent canonical ID assignment, so this index is not yet wired to live catalogue requests.

## Retrieval audit findings

- Legacy V1/V3 candidate generators request only page 1 from bounded provider pools (typically 20–40 per channel) and then cap the merged pool. This makes recall dependent on the first page and provider ranking.
- Legacy mood retrieval fans out to Shikimori, MAL, Simkl, TMDB, AniList tags/genres and Jikan genres, but uses small fixed page sizes, broad fallbacks and separate deduplication/ranking logic.
- Jikan rows were previously assigned `anilist_id: 0` while using MAL ID as the row ID; this is an identity ambiguity, not a valid cross-provider mapping.
- New architecture therefore starts with a provider-neutral local index and keeps external catalogue search as an adapter/channel rather than the entire retrieval system.

## Validation

Run the dedicated library test workflow before merge. Whole-app typecheck remains separately blocked by the known mismatch in untouched anime detail UI.


## Merge and validation result

- The local index implementation is present on `main` in commit `3963ea06d737b60a35300bee9d2488aa74075a46`.
- Regression tests and this checkpoint merged through PR #16: https://github.com/sixtoast/Anime-nexus-remustered/pull/16
- PR #16 squash merge commit: `05c27dcb5351894e664c893aba18ebb62ef718c4`.
- Dedicated library workflow passed: **89 tests passed, 0 failed**, across eleven suites. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48890835366).
- The quality workflow passed Python artwork-analysis and visual-layout tests, then failed at the known TypeScript mismatch in untouched `app/anime/[id]/page.tsx`; build was skipped.
- The PR branch was two commits behind main due the preference-matching and feature-retrieval merges, but GitHub confirmed it was mergeable and it was merged. No UI files changed.
