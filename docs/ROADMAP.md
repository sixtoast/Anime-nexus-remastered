# Product roadmap

## Phase 0 — Foundation and audit

- [x] Create clean repository
- [x] Record product principles
- [x] Inventory legacy systems and reuse candidates
- [ ] Review exact source modules and their tests
- [ ] Choose app scaffold and dependency baseline
- [ ] Establish CI, lint, typecheck and test gates
- [ ] Define design tokens and component conventions

## Phase 1 — Core platform

- [ ] App shell, navigation and responsive layout
- [ ] Home dashboard with meaningful, configurable sections
- [ ] Search and browse
- [ ] Anime detail route
- [ ] Shared anime identity and provider layer
- [ ] Loading, empty, error and offline states

## Phase 2 — Personal library

- [ ] Watchlist and status management
- [ ] Episode/progress tracking where reliable data exists
- [ ] Import/export and local persistence
- [ ] AniList connection
- [ ] MAL connection and safe synchronisation
- [ ] Data backup and migration path

## Phase 3 — Discovery intelligence

- [ ] Seasonal and airing pages
- [ ] Mood and viewing-intent discovery
- [ ] Taste profile
- [ ] Recommendation ranking and explanations
- [ ] Feedback loop, novelty and fatigue controls
- [ ] Evaluation fixtures and regression tests

## Phase 4 — Supporting tools

- [ ] Compare titles
- [ ] Franchise / watch-order explorer
- [ ] Statistics and completionist tools
- [ ] Image/source identification where provider access is reliable
- [ ] Calendar export
- [ ] Other tools only when they earn their place

## Phase 5 — Optional intelligence and polish

- [ ] AI assistant with user-controlled provider configuration
- [ ] AI-powered explanations and natural-language discovery
- [ ] PWA install/offline essentials
- [ ] Cinematic portal integration
- [ ] Accessibility, performance and visual regression pass

## Delivery rule

Each phase must leave the application usable. Do not start the next phase by leaving broken routes, fake data, placeholder interactions or untested migrations behind.
