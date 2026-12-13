# AniList eligibility adapter checkpoint — 2026-12-13

## Scope

Backend-only adapter from the frozen AniList benchmark snapshot to the source-attributed eligibility metadata contract. No UI, routes, components, styles, artwork or visual-layout files changed.

## Added

- `lib/anilist-eligibility-adapter.ts`
- `lib/anilist-eligibility-adapter.test.ts`

## Mapping

- AniList `Media.format` → format.
- `Media.episodes` → episode count.
- `Media.duration` → episode duration; for MOVIE only, it also supplies total runtime.
- `Media.startDate.year` → release year. `seasonYear` is deliberately not substituted because it is not the exact start date.
- `Media.tags[].name` → content tags, preserving null as unknown and an empty array as known-empty.
- Audio languages, dub status and streaming availability remain null/unknown. AniList's catalogue metadata does not prove them.

Every mapped field includes source, exact GraphQL source field, source URL, capture/observation timestamp and freshness. Snapshot records are current only when the requested as-of timestamp exactly matches the snapshot capture time; earlier queries become unknown to prevent future-data leakage, and later queries treat the frozen facts as stale.

## Snapshot query change

The AniList snapshot query now requests `startDate { year }` and fingerprints it as part of the full snapshot. The generated catalogue snapshot ID therefore changes when the query or captured facts change.

## Validation

Pending CI. Tests use deterministic fixtures; no live AniList requests were run.

## Validation result

- PR #34: https://github.com/sixtoast/Anime-nexus-remustered/pull/34
- Dedicated domain/library workflow: **140 tests passed, 0 failed**, across nineteen suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No live AniList requests were run and no UI files changed.
