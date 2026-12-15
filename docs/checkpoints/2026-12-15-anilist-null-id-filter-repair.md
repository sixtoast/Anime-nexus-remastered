# AniList benchmark null-ID-filter repair checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/anilist-query-null-filter-v2`  
**Base:** current `main` after PR #85  
**Scope:** AniList benchmark exporter and snapshot provenance only. No UI changes.

## Confirmed diagnosis

The temporary diagnostic workflow on `benchmark/one-off-post-retry-2026-12-15` tested the same AniList field selection with and without the nullable `id_in` argument:

- Minimal unfiltered Page query: HTTP 200.
- Full benchmark field selection without `id_in`: HTTP 200.
- The same full selection with `id_in: null`: HTTP 500 (`Internal Server Error`).

This establishes a concrete request-construction defect: ordinary exporter calls included `ids: null`, which caused the GraphQL query to pass a null ID filter.

Diagnostic run: https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49533970898

## Repair

- Split the GraphQL operation into an unfiltered catalogue query and a separate exact-ID query.
- Use the unfiltered query for normal popularity, score and ID-sorted slices; omit both the `ids` variable and `id_in` argument.
- Use the filtered query only when exact required IDs are supplied. Its variable is non-null `[Int!]!`.
- Add a shared request builder with validation for page, page size and 1–50 unique positive IDs.
- Fingerprint both GraphQL operations together in the snapshot's query SHA-256, so provenance binds every query form used by the exporter.
- Preserve all strict snapshot, slice completeness, duplicate-consistency and parser validation already merged to `main`.

## Regression coverage

- Ordinary requests use the unfiltered query and do not contain an `ids` variable.
- Exact-ID requests use the filtered query and include the requested IDs.
- Empty exact-ID lists are rejected.
- Snapshot query provenance equals the combined query-set fingerprint.

## Validation status

CI is required before merge. No new live AniList export is claimed here. The diagnostic evidence is from the isolated GitHub Actions run above. No ranking weights, production profiles, paid services or UI files changed.
