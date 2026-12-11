# Product roadmap

## Phase 0 — Foundation and audit

- [x] Create clean repository
- [x] Record product principles
- [x] Inventory legacy systems and reuse candidates
- [x] Review initial recommendation architecture and document findings
- [ ] Review exact source modules and their tests
- [ ] Establish CI, lint, typecheck and test gates
- [ ] Finalise design tokens and component conventions

## Phase 1 — Core platform

- [x] Initial app shell, navigation and responsive layout (visual foundation; functional destinations remain to be connected)
- [x] First asymmetric editorial landing-page implementation (visual foundation; catalogue integration and design review remain; specification: [Landing page art direction](LANDING_PAGE_ART_DIRECTION.md))
- [ ] Search and browse
- [ ] Anime detail route
- [ ] Adaptive anime world renderer, including locally analysed artwork, approved scroll-scrub media and hover-only modal previews (specification: [Anime world experience and media system](ANIME_WORLD_EXPERIENCE.md))
- [ ] Shared anime identity and provider layer
- [ ] Loading, empty, error and offline states

## Phase 2 — Personal library

- [ ] Watchlist and status management
- [ ] Episode/progress tracking where reliable data exists
- [ ] Import/export and local persistence
- [ ] AniList connection
- [ ] MAL connection and safe synchronisation
- [ ] Data backup and migration path

## Phase 3 — Recommendation intelligence

- [ ] Canonical catalogue identity/franchise graph
- [ ] Evidence-first item fingerprints and calibrated uncertainty
- [ ] Multi-interest user taste model
- [ ] Multi-channel candidate retrieval
- [ ] Deterministic ranking and list optimisation
- [ ] Consent-aware outcome event ledger
- [ ] Recommendation Lab and temporal offline evaluation
- [ ] Optional AI intent parser and shadow reranker
- [ ] Online experiments and release gate

## Phase 4 — Supporting tools

- [ ] Seasonal and airing pages
- [ ] Compare titles
- [ ] Franchise / watch-order explorer
- [ ] Statistics and completionist tools
- [ ] Image/source identification where provider access is reliable
- [ ] Calendar export
- [ ] Other tools only when they earn their place

## Phase 5 — Companion system (final major subsystem)

- [ ] Reassess the entire legacy Lantern/companion architecture
- [ ] Redesign identity, personality, voice and interaction model
- [ ] Rebuild memory, continuity and retrieval
- [ ] Permission-gated tools, autonomy and audit history
- [ ] Visual presence and optional cinematic arrival
- [ ] Performance, privacy and graceful fallback
- [ ] Integrate only after core platform and recommendations are stable

## Delivery rule

Each phase must leave the application usable. Do not start the next phase by leaving broken routes, fake data, placeholder interactions or untested migrations behind.
