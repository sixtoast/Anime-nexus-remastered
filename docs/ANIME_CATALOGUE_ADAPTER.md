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
