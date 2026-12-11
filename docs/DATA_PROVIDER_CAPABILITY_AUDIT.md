# Data provider capability audit (11 December 2026)

This document is an implementation constraint, not a promise that every provider field is populated for every title. Capabilities below are taken from provider documentation. Coverage, freshness, completeness and consistency must be measured against a real catalogue sample before a field becomes a ranking dependency.

## Non-negotiable data rule

Never present a Nexus-derived concept as a provider-supplied fact. Every feature must carry:
- value and type;
- provenance: provider / user / Nexus-derived / editorial;
- source record and source field(s);
- confidence or reliability;
- timestamp/version and freshness where applicable;
- whether it is safe to expose (e.g. spoiler/adult flags).

Unknown is not false, neutral, or a positive match. Missing data must remain missing.

## Provider capability matrix

| Provider | Documented anime data | Useful recommendation inputs | Important limitations |
|---|---|---|---|
| AniList GraphQL | Titles, synopsis, format/status, dates, episode count/duration, genres, tags, tag category/rank, spoiler/adult flags, studios, staff, characters, relations, recommendations, reviews, score/popularity/trending, banner/cover, trailers, streaming episode links | Strongest primary catalogue; tag ranking/category and franchise relations; native recommendations as one candidate source | Genres/tags are community/catalogue metadata, not a dedicated emotional taxonomy. Tag availability and relevance vary. Spoiler/adult flags require care. GraphQL query shape is flexible, but request limits apply. |
| Jikan / MyAnimeList data | Titles, synopsis/background, format/source/status, episode/duration, score/rank/popularity/favourites, studios/producers, genres, explicit genres, themes, demographics; dedicated relations, characters, staff, recommendations, reviews, videos and themes endpoints | Cross-check metadata; MAL themes/demographics; recommendations and reviews as auxiliary retrieval/evidence; source/production facts | Jikan is an unofficial MyAnimeList API wrapper, not an independent expert annotation service. Themes and demographics are not emotional tags. It inherits upstream data quality and has its own rate limits/availability. |
| Kitsu JSON:API | Anime resources, categories, relationships, episodes, characters, staff and related media; filter by categories and include related resources | Independent catalogue cross-check; category/relationship signals; episode and character context | Categories are not a rich affective taxonomy. API is JSON:API with page limits and mature-content visibility rules; search uses Algolia. Treat mapping/coverage as needing validation. |
| AnimeThemes | Anime production records, year/season/format/synopsis, anime series/studios/synonyms, OP/ED themes and entries, video resources and associations | Soundtrack/OP/ED discovery and a richer world page; possible soundtrack descriptors only if derived from actual audio analysis | It is an OP/ED repository, not a general anime catalogue or emotion-tag source. Video availability and licensing/terms must be checked before playback or redistribution. |
| AniDB (candidate, not yet approved) | Its database is known for detailed anime tags and relations, but integration feasibility, access terms, API constraints and field semantics have not yet been verified in this project | Potentially useful extra tag and relation source if access is reliable and permitted | Do not build against it until we have verified current official docs, rate/usage rules, and representative coverage. |

## Verified documentation

- AniList Media object: https://docs.anilist.co/reference/object/media
- AniList MediaTag object: https://docs.anilist.co/reference/object/mediatag
- AniList query and filtering: https://docs.anilist.co/reference/query
- AniList Media query guide: https://docs.anilist.co/guide/graphql/queries/media
- AniList rate limiting: https://docs.anilist.co/guide/rate-limiting
- Jikan API specification: https://github.com/jikan-me/jikan-rest/blob/master/storage/api-docs/api-docs.json
- Jikan anime resource field mapping: https://github.com/jikan-me/jikan-rest/blob/master/app/Http/Resources/V4/AnimeResource.php
- Kitsu API docs: https://hummingbird-me.github.io/api-docs/
- AnimeThemes API docs: https://github.com/AnimeThemes/animethemes-api-docs

## Important AniList nuance

AniList has a real tag system. A MediaTag has a name, description, category, rank (relevance ranking for that media), spoiler flags and adult flag. Media can be filtered by tags and tag category. This is useful, but it does not mean AniList provides a comprehensive, calibrated emotion model. The provider docs describe tags as themes/elements of media, not a validated psychological or affective ontology.

Do not use the word "emotion tags" for AniList tags unless a particular tag has been explicitly verified and its meaning supports that use. Even then, treat it as a catalogue tag, not an objectively measured audience response.

## AniList rate-limit risk

The official rate-limit guide currently warns of a degraded temporary limit of 30 requests/minute, while stating the normal limit is 90 requests/minute. It exposes rate-limit headers and documents a timeout after exceeding limits. Therefore:
- centralise all provider traffic behind server-side adapters;
- cache catalogue records and use stale-while-revalidate where appropriate;
- batch GraphQL fields and avoid N+1 calls;
- respect response headers, 429, Retry-After and burst limiting;
- make provider failure graceful and visible in telemetry;
- never assume the normal limit is currently active.

## Recommendation feature policy

### Direct provider facts (can be used as such with provenance)
- genre, source format, release format/status, episode count and duration;
- explicit catalogue tags and tag category/rank;
- synopsis text (as supplied, with source);
- studios, staff, characters and franchise relations;
- ratings/popularity/recommendations as provider-specific aggregate signals;
- MAL themes/demographics as MAL-derived catalogue labels;
- Kitsu categories and relationships as Kitsu-derived labels.

### Nexus-derived features (must be labelled as inference)
- emotional tone (e.g. comforting, devastating, bittersweet);
- relationship dynamics and chemistry;
- comedy style, tension, catharsis and atmosphere;
- pacing/energy and cognitive load;
- similarity based on synopsis semantics;
- "if you liked X, you may like Y" explanations beyond direct provider recommendations.

Derivation should start with transparent rules and evidence extraction, then use a controlled semantic model only where it demonstrably improves quality. Each inferred feature needs evidence spans, confidence, model/version and a way to correct it. Do not fill sparse metadata with made-up values.

## Required validation before selecting dependencies

For every provider, build a repeatable sample benchmark:
1. Sample anime across eras, formats, popularity tiers, seasons, genres and obscure/short-form works.
2. Measure field coverage, null rates, tag counts, duplicate/contradictory labels and freshness.
3. Compare cross-provider identity matching and conflicts.
4. Manually inspect a stratified sample of tags and inferred features.
5. Record latency, rate limits, error rates, terms and any restrictions on caching/display.
6. Decide which fields can be ranking signals, weak signals, display-only or excluded.

No provider should be selected for an emotion dimension just because its schema has a generic `tags`, `categories` or `themes` array.

## Design consequence

The world-entry UI can use official key art, banners, synopsis, character imagery, trailers and soundtrack resources where available and permitted. The system should not invent official visual assets or pretend that API metadata gives a complete artistic description. When a provider lacks background art or reliable character imagery, use a designed fallback based on the actual poster/cover and a restrained editorial treatment rather than synthetic fake canon.
