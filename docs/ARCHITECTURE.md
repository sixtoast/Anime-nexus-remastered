# Architecture principles

## Proposed direction

A modular Next.js App Router application with React and TypeScript is the leading migration path because the mature Anime Nexus codebase already uses it and contains domain logic worth preserving. Final dependency versions and runtime choices must be verified before scaffolding.

## Boundaries

- **App routes:** compose pages and route-level data loading.
- **UI components:** presentation and user interaction; no provider-specific business logic.
- **Domain modules:** anime identity, watchlist rules, preferences, recommendations and schedule logic.
- **Provider adapters:** AniList first, optional catalog/enrichment providers behind stable interfaces.
- **Persistence:** explicit repositories/adapters for local data and authenticated account sync.
- **Server-only integrations:** OAuth secrets, provider credentials and privileged database operations.
- **AI layer:** optional orchestration over approved domain tools; never a source of fabricated catalog facts.

## Data principles

- AniList ID is the canonical anime identifier when available.
- External IDs are mapped through an explicit identity record with confidence and provenance.
- Optional providers must never block core detail pages.
- Cache by provider, identity and query semantics; define freshness and invalidation.
- Preserve source attribution for enrichment.
- Distinguish missing data from zero, false or confirmed absence.

## UI principles

- Mobile-first responsive layout.
- Clear information hierarchy and restrained visual language.
- Shared tokens for colour, typography, spacing, radius, elevation and motion.
- Consistent page widths and predictable navigation.
- Small interactive client islands; server-render static composition where practical.
- Every primary action must work; no decorative controls pretending to be functional.
- Reduced-motion support and accessible keyboard/focus states.
- Performance tiers for expensive visual effects.

## Engineering guardrails

- No patching source files during postinstall.
- No giant global state store for unrelated features.
- No duplicate anime identity or recommendation pipelines.
- No direct provider calls scattered through UI components.
- No silent fallback that disguises errors as valid results.
- No dependency added without a clear use case.
- Typecheck, lint and tests must pass before merging.
- Migrations must preserve or explicitly convert existing user data.
