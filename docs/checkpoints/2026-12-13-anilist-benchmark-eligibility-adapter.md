# AniList benchmark eligibility adapter checkpoint — 2026-12-13

## Scope

Backend-only adapter from frozen benchmark catalogue snapshots to source-attributed eligibility metadata. No UI or production user identity changes.

## Added

- `lib/anilist-benchmark-eligibility.ts`
- `lib/anilist-benchmark-eligibility.test.ts`
- `docs/ANILIST_BENCHMARK_ELIGIBILITY_ADAPTER.md`

## Validation boundaries

The adapter maps only AniList fields that are directly represented in the snapshot: format, episode count and episode duration. It deliberately leaves exact release year, total runtime, audio languages, dub status, streaming availability and content-safety tags unknown. `seasonYear` is not silently treated as premiere year; episode count × duration is not represented as verified total runtime; catalogue tags are not treated as exhaustive safety evidence.

Freshness is derived from a caller-supplied maximum age, not a hidden hard-coded TTL. Benchmark-local IDs remain benchmark-only and must not enter production identity or profile storage.

## Validation

Pending CI.
