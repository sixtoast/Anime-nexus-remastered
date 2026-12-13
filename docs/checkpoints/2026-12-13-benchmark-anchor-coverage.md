# Benchmark anchor coverage checkpoint — 2026-12-13

## Problem

The frozen AniList exporter samples bounded popularity, score and ID-descending slices. A fixed authored query suite may contain valid provider IDs that are not guaranteed to appear in those bounded samples. The suite compiler correctly rejects missing anchors, but users would otherwise have to increase sample depth or manually repair the snapshot.

## Change

- Added optional `--include-ids` to `scripts/export-anilist-benchmark-snapshot.ts`.
- Added optional GraphQL `id_in: $ids` to the benchmark catalogue query.
- Added input validation for positive safe integer IDs, duplicate IDs and a 50-ID maximum.
- Added a separately audited `required-ids` slice and verified every requested ID was returned.
- Kept the exact-ID request sequential and paced using the same conservative request delay.
- Snapshot construction deduplicates explicit IDs against the catalogue slices.
- Updated snapshot, offline benchmark and query-suite documentation.
- Added snapshot tests for the required-ID slice and query filter.

## Anime Nexus suite command

```bash
npm run benchmark:catalogue:anilist -- --pages-per-slice=10 --include-ids=171018,20464,108465,21202,21355,108632,119661
```

The explicit IDs cover Dandadan, Haikyuu!!, Mushoku Tensei, KonoSuba and the Re:Zero main/season continuation chain. The exporter fails if AniList does not return every requested ID.

## Boundaries

This only guarantees inclusion of the listed anchor/franchise records. It does not make the sampled catalogue representative, establish relevance labels or justify ranking-weight changes. No UI changes, live user profile access or paid inference.

## Validation

Pending CI.

## Validation

- PR #51: https://github.com/sixtoast/Anime-nexus-remustered/pull/51
- Domain/library workflow: **186 tests passed, 0 failed**, across 28 suites.
- Artwork analysis and artwork layout-selector checks passed.
- Application type-check remains blocked only by the existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- Vercel preview is blocked by the free daily deployment cap.

## Merge result

- PR #51 merged into `main` using squash commit `ac35fd8f4b99b8db855273bec58b6c3a5c2b0916`.
