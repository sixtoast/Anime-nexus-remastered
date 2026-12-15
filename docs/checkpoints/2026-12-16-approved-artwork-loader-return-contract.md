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

Exact-head CI for PR #137:
- Quality workflow run `49675450338`: **passed**. Local artwork analysis, artwork layout selector, application typecheck and production build all completed successfully.
- Library/domain workflow run `49675450281`: **passed**, **456/456 tests**, 0 failures.
- The previously recurring `ArtworkResolution` TypeScript error is resolved by the corrected loader contract.
- Vercel's separate deployment status remained rate-limited for 24 hours; this did not affect GitHub Actions validation or the merge.

## Merge record

- PR #137: https://github.com/sixtoast/Anime-nexus-remustered/pull/137
- Merged by squash into `main`.
- Merge commit: `c50807a73c6101ee1f86a71a3ab3a22101e9468c`.
- Feature branch `fix/approved-artwork-loader-return-type` was reset to the merged `main` commit and verified for zero ahead/behind divergence.

## Safety and scope

This is a type-contract correction, not a relaxation of artwork review. Unapproved, unknown, stale, malformed or spoiler-unreviewed assets remain unavailable. No paid service, external image fallback, database write or migration is involved.
