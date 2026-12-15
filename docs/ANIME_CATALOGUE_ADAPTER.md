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


## Production eligibility metadata

`lib/production-eligibility-metadata.ts` maps the live AniList record into the separate hard-eligibility metadata contract, linked to the exact catalogue generation ID. It carries provider provenance for only these fields:

- format (`Media.format`);
- episode count (`Media.episodes`);
- episode duration (`Media.duration`);
- release year (`Media.seasonYear`, or `Media.startDate` only when seasonYear is absent).

Total runtime is derived by the eligibility evaluator from episode count × episode duration when both are known; it is not stored as a second provider fact.

The current AniList adapter does not establish audio language, English dub status, a controlled content-warning taxonomy, or region/provider streaming availability. Those values remain `null` with no provenance. Genres and general thematic tags are not repurposed as content warnings. Adult and unknown-adult records, and records without resolved canonical identity, are excluded.

### Eligibility freshness

A source's `freshness: "current"` label is not trusted indefinitely. `hydrateCandidateEligibilityMetadata` now requires a caller-supplied, versioned `EligibilityMetadataFreshnessPolicy` with a positive maximum age for every eligibility field. Retrieval older than that field's configured age is downgraded to unknown before hard-constraint evaluation. There is deliberately no hidden default TTL: the production caller must choose and version the policy appropriate to its refresh cadence. Expiring availability evidence is also checked against its own `expiresAt` value.

The freshness-policy version and stale/unknown counts are retained in hydration diagnostics. Production catalogue snapshot schema v3 embeds the sorted eligibility records in the same immutable JSONB generation payload as the ItemProfiles. The eligibility records are included in the SHA-256 content hash and generation ID, so a change to hard-eligibility facts necessarily creates a different catalogue generation. The stored content omits the generation ID while hashing to avoid a circular dependency; the ID is attached when records are hydrated for request-time eligibility checks. Migration `0004_catalogue_eligibility_metadata.sql` upgrades the schema constraint to v3 and requires one eligibility record per indexed profile. The migration is not applied automatically.


### Immutable snapshot binding

- Every indexed profile must have exactly one eligibility metadata record with the same canonical ID.
- Records are sorted by canonical ID and validated for field types, provenance and timestamp chronology before the snapshot hash is accepted.
- Metadata is committed in the same immutable generation payload; it is not stored in a separately mutable table.
- Changing an eligibility fact changes the generation hash/ID, even if the interpreted ItemProfile features remain unchanged.


## Consented recommendation request orchestration

`lib/consented-production-recommendation.ts` is the strict consent-aware request boundary between the production catalogue runtime context and the unified `recommendAnime` service.

- Requires recommendation-learning consent before projecting user preferences.
- Builds profile and aggregate windows from one verified ledger revision and the exact ItemProfiles in the active catalogue generation.
- Does not invoke the scorer if consent is absent or a coherent preference snapshot cannot be obtained.
- Re-reads the ledger after scoring and discards the result if consent was withdrawn or the ledger revision changed during the request.
- Returns typed non-ready statuses instead of stale recommendations.

This is an in-process boundary, not an HTTP route. The general production runtime can still support cold-start discovery without learning consent; this wrapper is specifically for requests that use consented personal preference history. Scoring and eligibility/list/explanation policies remain explicit caller inputs.
