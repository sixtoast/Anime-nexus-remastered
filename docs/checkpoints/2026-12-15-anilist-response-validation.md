# AniList GraphQL response validation checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/anilist-response-validation`  
**Base:** `main` after PR #80  
**Scope:** Backend AniList benchmark exporter and parser only. No UI changes.

## Audit finding

The exporter previously validated the outer GraphQL Page envelope and pagination fields, then cast the untrusted `media` array directly to `AniListBenchmarkMedia[]`. A successful HTTP response could therefore contain malformed or incomplete nested fields and still cross the typed boundary. The later snapshot builder caught some invalid IDs/adult status but did not validate every selected nested field before mapping.

## Changes

- Extract a dedicated `parseAniListPagePayload` boundary that accepts `unknown` and validates the GraphQL response before returning typed media records.
- Reject GraphQL error responses even when a partial `data` object is also present.
- Validate requested/current page identity and `hasNextPage`.
- Validate every selected media field, nested title/date objects, tag fields, relation edges/targets, primitive types and integer constraints.
- Reflect schema nullability for genres, tag lists, tag safety fields and relation edges/targets. Null list entries and null relation targets are omitted when mapping into benchmark records rather than coerced into metadata.
- Keep missing required selected fields and malformed values fail-closed.
- Add parser tests for valid nullable metadata, GraphQL errors, missing fields, malformed tag flags, malformed relation IDs, malformed genres, nullable list entries, nullable relation targets and pagination mismatch.
- Wire the exporter to use the parser instead of a direct TypeScript cast.

## Official schema references

- AniList Media: https://docs.anilist.co/reference/object/media
- AniList MediaTag: https://docs.anilist.co/reference/object/mediatag
- AniList MediaEdge: https://docs.anilist.co/reference/object/mediaedge
- AniList Page and pagination: https://docs.anilist.co/reference/object/page
- AniList GraphQL connections: https://docs.anilist.co/guide/graphql/connections

The provider schema explicitly marks several media/tag fields nullable, including MediaTag category, rank and safety flags; the parser preserves these nulls instead of treating them as false/zero. Media and tag identity fields are validated as non-null positive integers.

## Validation

- GitHub Actions checks pending.
- No live export was triggered; no external API calls or catalogue files were created.
- No ranking weights, production catalogue, UI or paid services changed.
- The known unrelated application typecheck issue at `app/anime/[id]/page.tsx:83` remains out of scope.

## Next step

Run library tests and quality checks. Merge only after the new parser tests pass. Reset the feature branch to `main` and verify zero ahead/behind. After this boundary is secured, continue the audit of export completeness and snapshot provenance.
