# Eligibility metadata hydration checkpoint — 2026-12-13

## Scope

Backend-only metadata provenance and hydration. No UI, routes, components, styles, artwork or visual-layout code changed.

## Added

- `lib/eligibility-metadata.ts`
- `lib/eligibility-metadata.test.ts`

## Contract

- Eligibility metadata records are tied to a canonical candidate ID and exact catalogue snapshot ID.
- Every non-null field requires source, source field, source reference, observation timestamp, retrieval timestamp and freshness state.
- Missing provenance downgrades the field to unknown.
- Stale and explicitly unknown facts downgrade to unknown.
- Invalid/future timestamps, cross-snapshot records and invalid freshness values are rejected.
- Missing candidate records produce an all-unknown fact record and explicit diagnostics.
- Hydration reports current, stale, unknown, missing-provenance and missing-record counts.

## Pipeline integration

The retrieval-to-eligibility orchestration now accepts source-attributed metadata records, hydrates them against the requested catalogue snapshot, and passes only validated/current values to the eligibility filter. Unknown hard-constraint facts remain `needs-evidence`.

## Limitation

This is a strict hydration contract, not yet a live AniList/Jikan/Kitsu metadata repository or streaming-availability adapter. Those adapters must populate this record from source documentation and observed responses. No provider data or availability has been fabricated.

## Validation

Pending CI.

## Validation result

- PR #32: https://github.com/sixtoast/Anime-nexus-remustered/pull/32
- Dedicated domain/library workflow: **135 tests passed, 0 failed**, across eighteen suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No live provider data was used and no UI files changed.
