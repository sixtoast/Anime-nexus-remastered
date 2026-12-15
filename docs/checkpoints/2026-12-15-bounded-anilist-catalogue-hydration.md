# Bounded AniList production catalogue hydration — 2026-12-15

## Objective

Provide a reusable, bounded provider adapter for the production catalogue orchestration introduced in PR #110. This is a data-hydration primitive only; it does not choose catalogue membership or activate generations.

## Design

- Accepts an explicit list of 1–500 unique positive AniList IDs.
- Queries AniList GraphQL `Page.media(id_in: $ids, type: ANIME)` in sequential batches of at most 50.
- Reuses the existing provider-to-`AnimeDetailRecord` mapper so production records retain the same fact/provenance contract as the detail adapter.
- Validates untrusted nested provider data before mapping. GraphQL partial-error responses are rejected even if partial data is present.
- Requires `hasNextPage === false` for each bounded ID batch and rejects unexpected/duplicate provider IDs.
- Reports missing IDs explicitly and never returns partial records as a successful catalogue.
- Restores the caller's requested ID order regardless of provider result order.
- Preserves nullable AniList tag category/rank/spoiler/adult values. Feature extraction only uses tags with explicit false safety flags and known rank.
- Retries transient HTTP 408, 425, 429 and 5xx responses up to five attempts, honours Retry-After and X-RateLimit-Reset with a 120-second maximum wait, and applies a 2.1-second default delay between batches.
- Exposes injectable fetch/time/sleep functions for deterministic tests.

## Provider evidence

The current AniList documentation confirms:
- Page pagination is the supported way to retrieve multiple media records, with a maximum `perPage` of 50.
- `Page.media` supports the `id_in` filter.
- Media queries must specify `type: ANIME` because anime and manga IDs are not globally unique across media types.
- The API is currently documented as operating at a temporary 30 requests/minute limit; clients must honour Retry-After and X-RateLimit-Reset.

Official references:
- https://docs.anilist.co/guide/graphql/queries/media
- https://docs.anilist.co/reference/query
- https://docs.anilist.co/reference/object/page
- https://docs.anilist.co/guide/graphql/pagination
- https://docs.anilist.co/guide/rate-limiting

## Files

- `lib/anime-catalogue.ts`: batch query, runtime response validation, exact-ID checks, bounded retries and provider mapping.
- `lib/anime-catalogue.test.ts`: exact ID ordering, 50-ID chunking, sequential delay, missing/unexpected IDs, malformed nested values, partial GraphQL errors, 429 retry and invalid input.
- `lib/production-item-profile.ts`: explicit nullable rank guard so unknown tag rank is never treated as evidence.
- `docs/ANIME_CATALOGUE_ADAPTER.md`: adapter contract updated.

## Boundaries

- No catalogue ID discovery or popularity/seasonal selection policy.
- No database writes, migration execution, generation persistence or activation.
- No scheduled job, API route, UI change, ranking change or paid provider.
- The caller must provide the explicit provider ID list. A separate runner and dry-run process must be reviewed before this can activate production data.

## Validation

CI pending.
