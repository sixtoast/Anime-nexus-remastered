# Offline benchmark preference evidence checkpoint — 2026-12-13

## Scope

Allow benchmark query fixtures to exercise the preference-profile retrieval channel using synthetic, reproducible evidence.

## Changes

- Offline query fixtures may supply preferenceEvidence events with either benchmark item IDs or AniList itemProviderIds.
- Provider IDs resolve only against the frozen snapshot.
- The runner builds UserPreferenceProfile and AggregatedPreferenceProfile using the existing deterministic builders.
- Evidence must reference an item in the snapshot, have a valid timestamp no later than request.requestedAt, and use a unique sourceEventId.
- Synthetic preferenceEvidence cannot be mixed with prebuilt preferences/aggregates.
- Existing prebuilt profile + aggregate inputs remain supported as an advanced option.
- No live user preference data is read or written.

## Validation

- PR #47: https://github.com/sixtoast/Anime-nexus-remustered/pull/47
- Dedicated domain/library workflow: **181 tests passed, 0 failed**, across 27 suites.
- Artwork analysis and layout-selector tests passed.
- Application type-check remains blocked only by the pre-existing ArtworkResolution mismatch in untouched app/anime/[id]/page.tsx:83; build was skipped.
- Vercel preview is blocked by the free daily deployment limit; no UI files changed and no deployment is required.

## Merge result

- PR #47 merged into `main` using squash commit `760e0dda13f95b12613a5f9afe642e44529bda15`.
- The feature branch was reset to the merged `main` commit after merge, leaving no forward/behind drift.
