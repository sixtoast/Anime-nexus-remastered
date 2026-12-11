# Anime Nexus Remastered

A cleaner, faster, more coherent anime discovery and personal tracking platform.

This is a deliberate second-generation product, not a wholesale rewrite of every old screen. We preserve proven product capabilities and selectively migrate reliable systems from the previous Anime Nexus repositories.

## Product principles

- **Useful before impressive:** every feature must solve a real anime-related need.
- **One coherent interface:** consistent navigation, hierarchy, spacing, typography and interaction patterns.
- **Reuse proven logic:** migrate working data providers, identity resolution, recommendation intelligence, watchlist behaviour and integrations where they pass review.
- **No legacy clutter:** do not carry over abandoned experiments, duplicate systems, ornamental complexity or unrelated companion features.
- **Honest data:** show source, freshness and uncertainty; never fabricate availability, metadata or AI results.
- **Mobile-first, performance-aware:** responsive by default, with reduced-motion and low-power fallbacks.
- **Incremental delivery:** ship a reliable foundation and complete vertical slices rather than a large unfinished feature collection.

## Planned product areas

1. Home and personal anime dashboard
2. Search, browse and discovery
3. Anime detail pages
4. Watchlist and progress tracking
5. Seasonal, daily and airing schedule
6. Mood and intent-based discovery
7. Personal taste profile and recommendation engine
8. Anime tools and utilities
9. Account, preferences and external list synchronisation
10. Optional AI assistant, only where it adds real value

## Repository status

The repository starts intentionally clean. See:

- [Reuse audit](docs/REUSE_AUDIT.md)
- [Product roadmap](docs/ROADMAP.md)
- [Architecture principles](docs/ARCHITECTURE.md)
- [Anime world experience and media system](docs/ANIME_WORLD_EXPERIENCE.md)
- [Landing page art direction](docs/LANDING_PAGE_ART_DIRECTION.md)
- [Website reference research and MiroMiro extraction audit](docs/WEBSITE_REFERENCE_EXTRACTION_AUDIT.md)
- [UI implementation traceability](docs/UI_IMPLEMENTATION_TRACEABILITY.md)
- [Local artwork analysis pipeline](docs/LOCAL_ARTWORK_ANALYSIS.md)

## Development

The repository now contains a Next.js 16 / React 19 application foundation and the first asymmetric, responsive landing-page implementation. The landing page is a visual foundation only: catalogue data, search, accounts, watchlist persistence and recommendation integrations are not connected yet. The first adaptive-artwork layout selector and presentation component are also in place; the local image-analysis pipeline and anime detail route are not implemented yet.

- Run locally with `npm install` followed by `npm run dev`.
- Validate production compilation with `npm run build` and types with `npm run typecheck`.
- The first landing-page build is deployed through the connected Vercel project.
- No paid AI inference or token usage is required for the UI.

No old application code is assumed safe merely because it exists.
