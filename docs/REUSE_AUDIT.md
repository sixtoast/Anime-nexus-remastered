# Legacy reuse audit

## Source baseline

The main source inspected for this audit is `sixtoast/animenexus-lan15`, a mature Next.js implementation with roughly 992 tracked files. Earlier repositories include `sixtoast/animenexus` and several Lantern iterations.

The new repository is currently empty by design. The old repositories remain untouched.

## Reuse candidates

| System | Legacy source | Initial decision |
|---|---|---|
| AniList GraphQL provider and data types | `lib/anilist*`, `lib/providers/*` | Reuse after API and type audit |
| Anime identity and cross-provider mapping | `lib/anime-identity.ts` | Strong reuse candidate |
| Catalog fallback providers | Kitsu, Shikimori, Jikan adapters | Reuse selectively; isolate optional providers |
| Recommendation fingerprints and ranking | `lib/intelligence/**` | Preserve core algorithms; audit dependencies and tests |
| Mood and intent matching | `lib/mood-*`, `lib/viewing-intent*` | Reuse concepts and validated logic |
| Watchlist persistence and import/export | `lib/watchlist-*` | Reuse after migration and data-integrity tests |
| AniList / MAL integrations | `lib/*oauth*`, `lib/*sync*`, API routes | Reuse selectively; re-check OAuth and security boundaries |
| Anime detail enrichment and relations | `lib/deep-metadata.ts`, `lib/relation-merge.ts`, providers | Reuse with provenance and graceful fallbacks |
| Sauce lookup | `lib/sauce.ts`, `lib/sauce-preprocess.ts` | Optional feature; retain only if provider remains reliable |
| Calendar export and airing schedule | `lib/ics-calendar.ts`, schedule adapters | Reuse |
| Cinematic portal and transitions | `AnimeUniversePortal`, `AnimeUniverseDirectEntry`, `lib/anime-material.ts`, `lib/view-transition.ts` | Preserve visual concept and selected components; redesign integration |
| Lantern mascot / 3D world | `components/mascot/**`, `lib/mascot/**` | Not part of the initial core; defer unless it proves essential |
| R3F living shelf / spatial UI | `components/living-shelf/**` | Defer; high complexity and performance cost |
| Old global CSS and page compositions | `app/**/*.css`, legacy page components | Do not bulk-copy; rebuild the design system |
| Patch-heavy postinstall scripts | legacy `package.json` and `scripts/restore-*` | Do not migrate; replace with direct source fixes |
| Experimental ARG / unrelated surfaces | legacy tools and experiments | Exclude unless a clear product need is demonstrated |

## Core product capabilities to preserve

- Search and discovery
- Anime detail pages with meaningful metadata and relations
- Watchlist, status and progress
- AniList and MAL connectivity where supported
- Seasonal and airing information
- Mood / intent-based recommendations
- Taste profile and recommendation feedback
- Useful anime-specific tools
- AI assistance as an optional, truthful layer
- PWA support if it remains low-maintenance

## Migration rules

1. Migrate domain logic separately from UI.
2. Do not copy legacy CSS wholesale.
3. Every migrated module must have a known owner, dependencies and tests.
4. Remove duplicate sources of truth before adding new features.
5. Preserve user data formats where practical; write explicit import/migration adapters when they change.
6. External providers must fail independently; one optional API must not break core browsing.
7. No API keys or OAuth secrets in client bundles.
8. Keep old repositories unchanged until the replacement has passed feature and data-integrity checks.

## Known legacy concerns

- The mature app has many overlapping routes, components and styling layers.
- The legacy package has a long postinstall chain of source-rewriting scripts. This is a maintenance risk and must not be carried over.
- Some sophisticated recommendation signals coexist with older heuristic paths. Trace the actual production path before migrating ranking logic.
- The Lantern companion, 3D shelf, audio and cinematic systems are expensive in complexity and runtime cost. They are not prerequisites for a strong anime platform.
- Existing feature inventory documents are useful evidence, not proof that every feature is currently healthy.

## Audit status

Initial repository and documentation review completed. Detailed module-level code review and test coverage assessment remain open.
