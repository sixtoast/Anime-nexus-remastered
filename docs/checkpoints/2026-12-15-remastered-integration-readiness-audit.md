# Remastered recommendation integration-readiness audit

**Date:** 2026-12-15  
**Branch:** `audit/remastered-recommendation-integration-readiness`  
**Base:** `f77b8a54ab491e0e2faa3e2d168b9f1e3c72a3b0`  
**Scope:** Backend architecture audit only. No UI changes.

## Purpose

The recommendation specification requires one versioned backend service, canonical item identity, a reliable catalogue index, explicit preference evidence, and a benchmarked scoring policy before user-visible rollout. The remastered backend now has substantial domain, retrieval, eligibility, evidence, explanation, list-optimisation, feedback and evaluation modules. This audit checks whether those pieces are connected to the current application and whether a safe production integration can begin.

## Verified current application state

- The current application route tree contains the home page and `app/anime/[id]` detail page; it contains no `app/api/recommend` or other recommendation API route.
- The home page is currently an editorial/discovery landing surface. Its discovery links are anchors, not calls to a recommendation service.
- The anime detail page reads catalogue data through `getAnimeDetail`; it does not call `recommendAnime`.
- The recommendation orchestration facade in `lib/recommendation-service.ts` is exercised by its library tests, but no current application route or page imports it.
- The live detail record deliberately sets `identity.canonicalId: null`. It records AniList/MAL provider identifiers and mapping evidence, but does not assign or persist a Nexus-owned canonical ID.
- `lib/anilist-benchmark-profiles.ts` builds ItemProfiles from frozen benchmark snapshots. Its documentation explicitly says benchmark canonical IDs must not be copied into production profiles, watchlists or preference events.
- `recommendAnime` requires a populated `LocalAnimeIndex`, a canonical ItemProfile map, a preference profile and aggregates, eligibility metadata, a catalogue snapshot ID, user state, and injected scoring/list/explanation policies. The current detail adapter does not supply that production dependency set.
- The service intentionally requires an injected scorer and does not ship calibrated production ranking weights. The human-labelled frozen-catalogue benchmark has not yet been run to completion.

## Integration blockers

| Blocker | Why it matters | Required resolution |
|---|---|---|
| No production identity repository | Provider IDs cannot safely stand in for Nexus canonical IDs; benchmark IDs are isolated by design. | Implement persistent provider-identifier-to-canonical-entity assignments, conflict handling and audited evidence. |
| No production ItemProfile adapter | The existing profile builder consumes benchmark snapshot records, not live catalogue records. | Build a provider-neutral profile adapter that accepts only resolved canonical identities and preserves source facts, evidence, freshness and unknowns. |
| No production index lifecycle | The local index is an in-memory query engine. No application-level repository/cache lifecycle is currently wired. | Define snapshot/version loading, refresh, atomic replacement, memory bounds and failure behaviour before exposing it to requests. |
| No production preference source | The service requires a validated user profile and stable/recent/session aggregates. | Connect the consent-aware feedback service and preference builder to a durable or explicitly local-first user state boundary. |
| No production eligibility repository | Hard constraints require source-attributed eligibility metadata and user exclusions. | Define how verified metadata and user library/suppression state are loaded and freshness-checked. |
| No calibrated scorer | The service accepts a scorer by design; none is established as a production policy. | Complete the frozen-catalogue human-label benchmark and compare against baselines before choosing weights. |
| No application API boundary | No route currently invokes the unified service. | Add a server-side API only after the dependencies above have explicit contracts and fail-closed behaviour. |

## Safe next implementation sequence

1. Implement the persistent identity repository and its invariants first. A provider-native ID may be a lookup key, but it must never be silently minted as a Nexus canonical ID.
2. Add a production ItemProfile adapter separate from the benchmark-only builder. Require a resolved identity and retain provenance for every mapped fact and interpreted feature.
3. Define an immutable catalogue snapshot/index repository with atomic refresh and explicit stale/unavailable states.
4. Connect consented user evidence, preference aggregates, eligibility metadata and user state through server-side repositories.
5. Complete the human-labelled benchmark; select or calibrate a scorer only from measured comparisons.
6. Add a server-only recommendation API route with request validation, bounded work, privacy controls and integration tests.
7. Connect the existing UI only in a separately approved task. This audit does not authorise UI changes.

## Explicit non-goals

- Do not create production canonical IDs by prefixing AniList or MAL numeric IDs.
- Do not reuse benchmark canonical IDs in user data.
- Do not add placeholder scoring weights or use catalogue popularity as a proxy for personal relevance.
- Do not call the AniList API for every recommendation request.
- Do not expose the recommendation service before its required data sources and index lifecycle are present.
- Do not modify any UI route, component, styling or layout.

## Validation

This is a source/document audit, not a runtime benchmark. Evidence was inspected in the current `main` tree: `app/page.tsx`, `app/anime/[id]/page.tsx`, `lib/anime-catalogue.ts`, `lib/domain/anime-identity.ts`, `lib/domain/anilist-identity.ts`, `lib/anilist-benchmark-profiles.ts`, `lib/local-anime-index.ts`, `lib/recommendation-service.ts`, and the recommendation engine / benchmark specifications.

No claims about live recommendation quality, catalogue coverage or production latency are made.
