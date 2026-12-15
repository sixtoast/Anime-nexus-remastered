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

`lib/anime-catalogue-batch.ts` exposes `getAnimeDetailsBatch(ids)` for controlled catalogue builds:

- Accepts 1–500 unique positive AniList IDs supplied by the caller.
- Uses `Page.media(id_in: $ids, type: ANIME)` in sequential batches of at most 50.
- Validates the complete provider response, rejects GraphQL partial errors, unexpected/duplicate IDs and unexpected pagination continuation.
- Preserves nullable tag category, rank and safety flags; downstream feature extraction uses only explicitly safe tags with a known rank.
- Retries transient 408, 425, 429 and 5xx responses up to five attempts, honouring `Retry-After` and `X-RateLimit-Reset` with a 120-second cap.
- Applies a default 2.1-second delay between batches and restores the caller's requested ID order.
- Returns explicit missing IDs and never reports partial data as a successful result.

This is hydration only. It does not discover IDs, write to Neon, persist or activate a generation, schedule itself, expose an API route, or change ranking/UI behaviour. A separately reviewed runner must supply the ID list and pass the complete records to the production catalogue orchestration service.

Official provider references:
- https://docs.anilist.co/guide/graphql/queries/media
- https://docs.anilist.co/reference/query
- https://docs.anilist.co/reference/object/page
- https://docs.anilist.co/guide/graphql/pagination
- https://docs.anilist.co/guide/rate-limiting


## Production recommendation eligibility context

Production ItemProfiles retain one structured `contentTag` fact per AniList tag with a non-empty name and explicitly false adult/spoiler flags. A known high rank is required for feature interpretation, but not for a user's explicit content exclusion. The existing joined `tags` fact remains limited to higher-rank feature/search evidence; eligibility does not parse that display/search string back into tag names.

- `buildProductionEligibilityMetadata` maps source-attributed facts from a validated `ProductionCatalogueSnapshot`, keyed only by verified Nexus canonical IDs.
- `createProductionRecommendationCatalogueContext` builds the local index, canonical ItemProfile map, eligibility metadata map and generation ID from the same immutable snapshot.
- Provenance and freshness are validated during context assembly and again at recommendation-time hydration.
- AniList format, episode count, per-episode duration and release year are mapped only when valid source facts exist.
- Safe structured AniList tags can support explicit content-tag exclusions.
- Audio languages, dub status, streaming availability and total film runtime remain unknown unless a future provider supplies explicit evidence.

AniList describes `Media.duration` as the general length of each anime episode in minutes, not a guaranteed total film runtime. The eligibility stage therefore does not multiply movie episode duration into a claimed total runtime. A movie with only this AniList field remains in `needs-evidence` when a maximum-runtime hard constraint is requested. See the [AniList Media reference](https://docs.anilist.co/reference/object/media).

## Consistent preference projections

`RecommendationFeedbackService.buildPreferenceContext` returns the user profile and stable/recent/session aggregates from one consented ledger revision. It rechecks the ledger revision before returning, retries bounded concurrent updates, and returns `null` if consent is inactive/withdrawn or the ledger keeps changing. The profile and aggregate share one evidence projection and one as-of timestamp.
