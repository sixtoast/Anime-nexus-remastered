# AniList benchmark catalogue snapshot — 2026-12-13

## Scope

Backend-only data preparation. No UI, routes, components, styling, artwork or visual-layout code changed.

## Why this exists

The candidate-recall evaluator needs a frozen catalogue and stable item identifiers. The production detail adapter currently leaves `canonicalId: null` until the identity repository is persisted. This snapshot therefore creates a separate, deterministic provider-only identity namespace. It must not be reused in user profiles, production feedback or persistent identity assignments.

## Added

- `lib/anilist-benchmark-snapshot.ts`: pure mapping, snapshot construction and validation.
- `lib/anilist-benchmark-snapshot.test.ts`: deterministic contract tests.
- `scripts/export-anilist-benchmark-snapshot.ts`: opt-in AniList exporter.
- `data/benchmarks/catalogue-snapshots/.gitkeep`: local destination; generated catalogue snapshots are not committed by default.

## Sampling design

The exporter takes bounded, sequential pages from three separate AniList slices, with an optional exact-ID inclusion slice:
- `POPULARITY_DESC`: broad popular-title coverage;
- `SCORE_DESC`: highly rated coverage;
- `ID_DESC`: newer/high-ID catalogue coverage.
- `required-ids` (optional): exact AniList IDs supplied with `--include-ids`; these are fetched explicitly and deduplicated into the same snapshot.

Items appearing in multiple slices are deduplicated by AniList ID. Slice-level item counts are retained for audit. This is a deliberately biased catalogue sample, not a complete AniList catalogue and not a random population sample. It does not support whole-catalogue recall or long-tail coverage claims.

The default export is bounded to 10 pages per slice, 50 records per page, and at most 5,000 page-depth entries per slice. Requests are sequential with a conservative delay; pagination relies on `hasNextPage`, not the provider's `total` or `lastPage` fields.

## Data and safety boundaries

- Adult records are queried out and then rejected unless `isAdult === false`; unknown is not treated as safe.
- The export omits synopsis text, artwork URLs, trailers, user lists and personal data.
- It retains provider IDs, title variants, basic catalogue facts including exact `Media.startDate.year`, tags with spoiler/adult flags, relations, scores/popularity and source timestamps/URLs.
- Each record keeps its provider identifier and AniList source URL. The snapshot stores its query hash, capture timestamp, selection slices and source documentation. Its stable snapshot ID fingerprints the full normalised item facts as well as the selection metadata, and validation detects content drift.
- Benchmark entity IDs are deterministic hashes of AniList IDs in a benchmark-only namespace. They are not verified cross-provider mappings and do not imply AniList and MAL IDs are interchangeable.
- Generated snapshot JSON stays local under `data/benchmarks/catalogue-snapshots/` and is excluded from Git. Do not publish raw snapshots without reviewing provider terms and attribution requirements.

## Current limitations

This creates a reproducible catalogue input, not a relevance-labelled benchmark. Human relevance judgements are still required. Popularity/score/ID slices are useful for regression and broad coverage checks but do not establish a representative distribution. Later work should add documented stratified sampling and separate annotation sets for mood, similar-title, franchise and multi-interest queries.

## Run

```bash
npm run benchmark:catalogue:anilist -- --pages-per-slice=10 --include-ids=171018,20464,108465,21202,21355,108632,119661
```

This command makes live requests to AniList. It is not run in CI. Unit tests use deterministic fixtures and make no network calls.

## Official provider references

- https://docs.anilist.co/guide/graphql/queries/media
- https://docs.anilist.co/guide/graphql/pagination
- https://docs.anilist.co/guide/rate-limiting

The official documentation describes paginated `Page` queries, recommends relying on `hasNextPage` because `total` and `lastPage` may be inaccurate, and documents a 5,000-entry page-depth limit. The exporter uses bounded pages and `hasNextPage`.

## Validation

Pending CI. No live catalogue export was run as part of this change.

## Validation result

- PR #28: https://github.com/sixtoast/Anime-nexus-remustered/pull/28
- Dedicated domain/library workflow: **111 tests passed, 0 failed**, across fourteen suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped after type-check failed.
- The new snapshot module and exporter introduced no additional reported TypeScript errors.
- No live AniList export was run. The exporter remains opt-in.
- No UI files changed.

## Anchor-coverage hardening — 2026-12-13

The exporter now accepts an optional `--include-ids` comma-separated list (up to 50 positive AniList IDs). It fetches these IDs in one paced GraphQL request using `id_in`, verifies that every requested ID was returned, and adds them as a separately audited `required-ids` slice. Snapshot construction deduplicates them against the three catalogue slices. This prevents authored query anchors and synthetic preference items from silently disappearing merely because the bounded popularity/score/ID sample did not include them.

The exact-ID slice remains opt-in and does not change the default export. It does not make the surrounding catalogue sample representative or improve recall coverage beyond the explicitly included records.
