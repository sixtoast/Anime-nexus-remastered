# Validated paginated AniList production catalogue source — 2026-12-15

## Purpose

Provide a production-only, rate-limited AniList page source that maps live provider responses into `AnimeDetailRecord` values. This is deliberately separate from the offline benchmark exporter and its benchmark-specific data model.

## Query contract

- Uses the official AniList GraphQL `Page` query with `media(type: ANIME, isAdult: false)`.
- Supports the production discovery sort modes `POPULARITY_DESC`, `SCORE_DESC`, and `ID_DESC`.
- Requests only fields used by production item-profile facts/features/relationships plus provider identity and provenance fields.
- Validates page number, page size, page metadata, GraphQL errors, record shape, unique AniList IDs and continuation-page consistency before mapping.
- Maps records through the shared AniList-to-`AnimeDetailRecord` mapper. It does not assign Nexus canonical IDs.

## Pagination and provider limits

- `perPage` is limited to 50 and `page * perPage` to 5,000 records, matching AniList's documented Page depth limit.
- Pagination must use `hasNextPage`; the provider docs warn that total/lastPage can be inaccurate.
- The page source fetches one page at a time. `collectBoundedProductionCatalogue()` now composes explicit sort slices, follows `hasNextPage` through each configured window, records truncation in the coverage manifest and rehydrates the exact unique ID set. It still does **not** claim that one bounded discovery cohort is the complete AniList catalogue. The collection stage itself does not persist or activate generations.
- Default request spacing is 2,100 ms, below the currently documented degraded 30 requests/minute ceiling. The source serialises concurrent callers, respects `Retry-After` / `X-RateLimit-Reset`, and bounds retries to five.
- HTTP/GraphQL rate limits, network failures and malformed responses remain distinct failure outcomes.

## Files in this step

- `lib/anime-catalogue.ts` (exports the shared provider record mapper/type)
- `lib/anilist-production-catalogue-source.ts`
- `lib/anilist-production-catalogue-source.test.ts`

## Safety boundaries

- No benchmark profile, benchmark entity ID or benchmark exporter import.
- No identity repository writes or canonical ID minting.
- Adult content is excluded at the provider query and later profile construction still fails closed unless `adult === false`.
- No UI, API route, scorer or production generation activation changes.
- Tests use an injected fetcher; no live AniList requests are made by CI.

## Official provider documentation

- https://docs.anilist.co/guide/graphql/pagination
- https://docs.anilist.co/guide/rate-limiting
- https://docs.anilist.co/guide/graphql/queries/media

## Validation status

CI pending. The source tests cover page parsing, record mapping, bounds, duplicate detection, malformed responses, retry handling, rate-limit pacing and concurrent request serialisation.

## Final safeguards and validation

- Relation-title validation matches the exact nested GraphQL selection (`title { userPreferred }`) rather than requiring fields that the query does not request.
- The source serialises concurrent callers through one request queue, preventing simultaneous requests from bypassing the shared rate limiter.
- Successful responses with `X-RateLimit-Remaining: 0` block subsequent requests until `X-RateLimit-Reset`; 429 and GraphQL rate-limit responses also respect retry/reset headers.
- Network failures are distinguished from malformed response bodies; only the latter return `invalid-response`.
- Library suite: **381/381 passed**.
- Quality workflow artwork checks and all 381 tests passed. Application type-check reports only the existing unrelated UI error at `app/anime/[id]/page.tsx:83`; no new source/test TypeScript errors remain.
