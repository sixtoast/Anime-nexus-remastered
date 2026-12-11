# Development checkpoint — 2026-12-11

## Purpose

Record the current UI/backend boundary before further implementation. This checkpoint corrects the development sequencing: the UI is already active and must continue alongside the domain systems.

## Repository snapshot

- Repository: `sixtoast/Anime-nexus-remustered`
- Inspected branch: `main`
- Inspected tree commit: `20ebd138892d7d4c5a3e8f7426b1eaf7462b527e`
- At inspection, `main` was the only branch returned by GitHub.
- Legacy source repository: `sixtoast/animenexus-lan15`

This is a documentation checkpoint. No application source files were changed by this checkpoint.

## What already exists

### UI

- `app/page.tsx`: editorial landing page with an asymmetric opening scene, manifesto, three discovery entry points and a personal-library teaser.
- `app/globals.css`: current visual system and responsive styling.
- `app/anime/[id]/page.tsx`: server-rendered anime detail experience with overview, source-attributed synopsis, catalogue facts, provider tags and related entries.
- `components/anime/AdaptiveArtwork.tsx` and `approved-artwork.tsx`: artwork presentation components.
- `lib/visual-layout.ts`: deterministic layout selection from a supplied visual profile.
- `scripts/analyse_artwork.py`: local/offline artwork analysis preparation pipeline; it does not identify characters, prove rights or infer story/emotion.
- UI research and decisions are documented in `WEBSITE_REFERENCE_EXTRACTION_AUDIT.md`, `LANDING_PAGE_ART_DIRECTION.md`, `ANIME_WORLD_EXPERIENCE.md`, `LOCAL_ARTWORK_ANALYSIS.md` and `UI_IMPLEMENTATION_TRACEABILITY.md`.

The UI is an active implementation, not a future placeholder. The landing page is still a visual foundation; its discovery links and library teaser are not yet connected to catalogue, account, watchlist or recommendation workflows.

### Backend/domain foundation

- `lib/anime-catalogue.ts` contains a server-side AniList adapter and provider-neutral `AnimeDetailRecord`.
- Catalogue facts carry source field, provider and fetch timestamp.
- Missing provider values remain `null`.
- The detail route consumes the mapped record rather than raw AniList GraphQL data.
- The adapter is currently AniList-specific at the boundary; AniList ID is the first canonical ID, not a completed cross-provider identity system.
- There is not yet a recommendation service, persistent user library, event ledger, or canonical cross-provider identity resolver in the new repository.

## Agreed integration direction

1. Continue UI and backend in parallel through vertical slices.
2. Keep provider access and recommendation logic out of presentational components.
3. UI routes/components consume stable, typed domain read models and submit explicit user actions through server-side application services.
4. The recommendation engine remains deterministic and usable without paid AI inference. AI is not a required part of ranking or visual composition.
5. A single versioned recommendation service powers all recommendation surfaces. Different surfaces pass different task/intent parameters; they do not invent their own rankers.
6. Keep catalogue facts, inferred anime features, user preference evidence and presentation data distinct.
7. UI must distinguish unknown/unavailable data from confirmed absence and must not invent availability, semantic tags, or confidence.
8. Build complete vertical slices: domain contract + deterministic implementation + tests + one real UI integration + documented checkpoint.
9. Preserve the current art direction and reference-extraction decisions. Backend work should enrich the existing UI rather than force a generic card-based redesign.

## Planned UI-to-domain integration map

| UI surface | Domain capability required | Integration rule |
|---|---|---|
| Landing / home | Featured discovery and optional personalised shelves | Render useful editorial fallback when no user profile exists; do not block the page on recommendations. |
| Discover: By feeling | Intent request + feature retrieval | Explicit mood/experience selection becomes a typed request, not a separate scoring implementation. |
| Discover: By world | Catalogue search + feature/graph retrieval | Search and related-world exploration use canonical identities and provider-neutral records. |
| Discover: By connection | Anime graph + item-neighbour retrieval | Explain the relationship and distinguish provider-supplied relations from Nexus-derived links. |
| Anime detail | Catalogue facts, identity, relations, artwork manifest | Existing detail route remains the source-attributed composition; enrich it without moving provider logic into JSX. |
| Personal library | User list/progress repository + event ledger | Explicit rating, status and progress actions are persisted; completion is not automatically treated as satisfaction. |
| Recommendation shelves | Shared recommendation service | Show grounded reasons, uncertainty/unknowns and a stable impression identifier for feedback attribution. |

## Immediate next implementation sequence

### A. Finish the UI/backend contract audit
- Trace the current landing and detail routes against the documented art direction and current catalogue adapter.
- Identify which UI actions are real, which are placeholders and which need a domain contract.
- Keep the landing page responsive and useful while data integrations are added.

### B. Complete recommendation R0 audit
- Trace legacy recommendation entry points and all production call paths.
- Inspect feature/fingerprint taxonomy and provenance.
- Inspect profile construction, taste clusters, intent, feedback persistence and candidate retrieval.
- Run or reconstruct the actual legacy ranker baseline; do not use a synthetic proxy as proof.
- Record keep/rewrite/discard decisions and exact file references.

### C. Establish shared domain contracts
- Canonical anime identity and unresolved identity states.
- Provider-neutral catalogue/search result.
- Recommendation request, candidate, explanation and response.
- User library and append-only feedback event contracts.

### D. Ship one integrated vertical slice
Preferred first slice: an intent-led discovery surface that accepts a small set of explicit constraints, retrieves candidates deterministically, explains the evidence and renders through the existing visual language. Do not implement the full ranker before retrieval and evaluation foundations are ready.

## Branch and checkpoint discipline

- Keep the default branch usable.
- Use short-lived branches only for changes that genuinely need isolation.
- Checkpoint each meaningful milestone under `docs/checkpoints/` with date, scope, changed files, validation results, known gaps and next action.
- Merge completed branches promptly; do not allow long-lived branches to drift.
- Before a merge, compare against the current default branch and resolve conflicts deliberately.
- Do not claim tests/builds passed unless they were actually run.

## Validation status at this checkpoint

- Repository tree and current files were inspected through the connected GitHub integration.
- No local build, typecheck or test command was run in this checkpoint.
- No claim is made that the current application passes production build validation.

## Next checkpoint exit criteria

- UI/backend integration points are mapped to actual components and actions.
- Recommendation R0 audit has concrete file-level findings.
- Domain contracts are agreed before production scoring code is introduced.
- At least one vertical slice connects a real UI interaction to a tested deterministic domain service.
