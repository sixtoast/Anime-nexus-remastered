# Approved artwork loader return contract — 2026-12-16

## Objective

Remove the recurring TypeScript quality-workflow failure at `app/anime/[id]/page.tsx` without changing the anime detail UI or weakening the artwork approval boundary.

## Root cause

`getAnimeArtwork()` already returned only an approved artwork resolution or `null` at runtime. Its declared return type was broader (`ArtworkResolution | null`), which also included the `unavailable` variant. The detail page passed the result directly to `ApprovedArtwork`, whose prop correctly accepts only the approved variant. TypeScript therefore rejected the call even though the loader's implementation had already filtered unavailable results.

## Change

- Narrowed the loader's declared return type to `Extract<ArtworkResolution, { status: "approved" }> | null`.
- Documented that unavailable resolutions are collapsed to `null` at the loader boundary.
- Kept manifest parsing, checksum validation, rights approval, spoiler review, fail-closed behaviour and local-only asset resolution unchanged.
- No detail-page markup, component props, visual behaviour, artwork assets, recommendation code, ranking weights or database operations changed.

## Validation

Pending exact-head GitHub Actions checks:
- Typecheck / quality workflow must pass the previously failing detail-page assignment.
- Library/domain test suite must pass.
- Artwork analysis and layout tests must remain green.
- Production build should run after typecheck succeeds.

## Safety and scope

This is a type-contract correction, not a relaxation of artwork review. Unapproved, unknown, stale, malformed or spoiler-unreviewed assets remain unavailable. No paid service, external image fallback, database write or migration is involved.

## Merge record

Pending review and exact-head CI.
