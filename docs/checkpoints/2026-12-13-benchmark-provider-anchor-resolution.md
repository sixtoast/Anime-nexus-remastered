# Benchmark provider-anchor resolution checkpoint — 2026-12-13

## Scope

Make offline benchmark query fixtures easier to author without weakening benchmark identity boundaries.

## Changes

- Offline benchmark fixtures may now use either canonical benchmark anchor IDs or AniList provider IDs.
- Provider IDs are resolved against the exact frozen snapshot into benchmark-only canonical IDs before retrieval and packet generation.
- Supplying both ID forms for the same query or request is rejected.
- Unknown, malformed or out-of-snapshot provider IDs are rejected.
- Query metadata anchors and retrieval request anchors must still resolve to the same canonical ID set.
- Reviewer packets and retrieval continue to use benchmark-only canonical IDs; provider IDs do not leak into reviewer-facing output.

## Validation

- PR #46: https://github.com/sixtoast/Anime-nexus-remustered/pull/46
- Dedicated domain/library workflow: **179 tests passed, 0 failed**, across 27 suites.
- Artwork analysis and layout-selector tests passed.
- Application type-check remains blocked only by the pre-existing ArtworkResolution mismatch in untouched app/anime/[id]/page.tsx:83; build was skipped.
- Vercel preview is blocked by the free daily deployment limit; no UI files changed and no deployment is required.

## Merge result

- PR #46 merged into `main` using squash commit `3445b52a45932e453d4bb63f3dd30986108624ae`.
- The feature branch was reset to the merged `main` commit after merge, leaving no forward/behind drift.
