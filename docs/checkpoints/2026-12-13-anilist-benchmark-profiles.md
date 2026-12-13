# AniList benchmark profile builder checkpoint — 2026-12-13

## Scope

Backend-only preparation of local benchmark profiles. No UI changes, no network calls and no paid inference.

## Added

- `lib/anilist-benchmark-profiles.ts`
- `lib/anilist-benchmark-profiles.test.ts`
- `docs/ANILIST_BENCHMARK_PROFILE_BUILDER.md`

## Changed

- `lib/local-anime-index.ts` now indexes title, synopsis, genres and tags as lexical fields, with title weighted highest and genres/tags weighted lower.
- `lib/local-anime-index.test.ts` covers lexical retrieval using genre and tag facts.

## Data rules

- All IDs remain in the benchmark-only namespace from the frozen AniList snapshot.
- No popularity, favourites, average score or source URLs are added to ItemProfile facts.
- Genre/tag feature mappings are explicit, versioned and low-confidence.
- Adult/spoiler tags are excluded from features and lexical facts.
- Missing tags/genres create no negative evidence.
- AniList tags are not treated as a complete content-safety index.
- Relationship edges resolve only within the frozen snapshot.

## Validation

- PR #44: https://github.com/sixtoast/Anime-nexus-remustered/pull/44
- Dedicated domain/library workflow: **174 tests passed, 0 failed**, across 26 suites.
- Artwork analysis and layout-selector tests passed.
- Application type-check remains blocked only by the pre-existing ArtworkResolution mismatch in untouched app/anime/[id]/page.tsx:83; build was skipped.
- Vercel preview is blocked by the free daily deployment limit; no UI files changed and no deployment is required.
- The profile builder validates both the snapshot and each generated ItemProfile.

## Merge result

- PR #44 merged into `main` using squash commit `618cefd2049303c45869b7cc711271a474dfafe5`.
- The feature branch was reset to the merged `main` commit after merge, leaving no forward/behind drift.
