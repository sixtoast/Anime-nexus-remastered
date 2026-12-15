# Anime catalogue adapter

## First vertical slice: AniList

The application now has a provider-neutral `AnimeDetailRecord` and a server-side AniList adapter in `lib/anime-catalogue.ts`. Route components consume only this record, not raw AniList GraphQL objects.

### Data contract

Each catalogue fact carries:
- the provider value, or `null` when missing;
- provider and exact source field;
- reliability label (`provider-record`, not a claim of editorial truth);
- retrieval timestamp.

AniList ID is the canonical identity for this first adapter. MAL ID is retained as an external identifier. No cross-provider identity matching is implied.

### Request and failure behaviour

- One batched GraphQL request retrieves detail fields, main studios, relations and a small recommendation list.
- Next.js server-side fetch caching uses a one-hour revalidation window per AniList ID.
- The adapter uses an eight-second timeout and handles 404, 429, provider errors, invalid payloads and transport failures separately.
- Optional values remain `null`; missing episode counts, scores, genres and adult flags are not converted into zero, false or a positive signal.
- Provider-specific query and mapping code stays inside the adapter.
- No provider credentials or paid inference are required.

### Spoiler and adult handling

- Adult tags are excluded from the visible tag list.
- General-spoiler and media-spoiler tags are excluded from the default detail view.
- The raw tag record retains the provider's flags for later consent-aware views.
- A provider synopsis is displayed as supplied text after HTML markup is stripped; it is not presented as a Nexus-written summary.

### Artwork policy

The detail page does not directly display AniList cover/banner URLs. The provider audit treats media links as discovery metadata, not an automatic licence to process, host or reuse artwork. Until a local asset passes the separate rights and spoiler review workflow, the page uses an original CSS composition with a clear artwork-pending label.

The AniList cover colour is retained as provider metadata and used only as a subtle accent if it is a valid six-digit hex colour. It is not described as a locally analysed image palette.

### First detail page

Open `/anime/{anilistId}` to view a title. The page is an initial static editorial composition with responsive CSS, reduced-motion support, source attribution, missing-data states, relations and provider tag distinctions. It does not yet include the adaptive approved-artwork renderer, character/cast exploration, episode/chapter sequencing, or licensed scroll-scrub media.

The first layout borrows principles from the reference audit rather than copying site assets or page structures:
- MakeMePulse: staged entry and cinematic pacing.
- Landgoed van Maurik: progressive movement from entry into exploration.
- La Revoltosa: restrained, coherent title accent and repeated visual motif.
- Casa Momo: quiet editorial intervals.
- The Pudding: readable information chapters and scanning hierarchy.

No WebGL or model inference is required.

## Bounded production catalogue hydration

The server-side adapter also exposes `getAnimeDetailsBatch(ids)` for controlled production catalogue builds:

- Accepts 1–500 unique positive AniList IDs per invocation.
- Uses AniList's `Page.media(id_in: ..., type: ANIME)` query in batches of at most 50, avoiding one request per title.
- Preserves the caller's requested order after validating the provider response.
- Requires exact ID membership for each batch; missing IDs are returned explicitly and unexpected/duplicate IDs invalidate the entire result.
- Rejects GraphQL partial-error responses, malformed nested records and unexpected pagination continuation.
- Preserves nullable tag category/rank/safety flags rather than coercing unknown values to false or zero. Production feature extraction continues to use only tags whose adult/spoiler flags are explicitly false and whose rank is known.
- Handles transient HTTP 408, 425, 429 and 5xx failures with bounded retries; honours `Retry-After` and `X-RateLimit-Reset` up to a 120-second wait.
- Sends requests sequentially with a default 2.1-second inter-batch delay. The batch cap bounds one invocation to at most ten provider requests.
- Returns no partial catalogue on provider failure or an incomplete ID set.

This function is a hydration primitive, not a catalogue discovery policy. It does not search AniList, select IDs, write to Neon, activate a generation, schedule itself or expose an HTTP route. A separately reviewed ingestion runner must supply the exact ID list and pass the complete records to the production catalogue orchestration service.
