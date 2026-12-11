# Backend-only development checkpoint — 2026-12-11

## Non-negotiable scope boundary

The user explicitly instructed that the UI is already underway and must be left alone.

For this phase, do not modify:
- `app/**` route/page UI
- `components/**` presentation components
- `app/globals.css`, component styles or design tokens
- artwork assets, artwork-analysis pipeline or visual-layout logic
- landing-page/detail-page compositions or UI research documents, except if the user explicitly asks for a documentation-only correction

Allowed work:
- backend/domain modules
- provider adapters and identity systems
- recommendation engine and evaluation
- data contracts, repositories, persistence and tests
- backend architecture/audit/checkpoint documentation

Do not integrate recommendation surfaces into UI until the user explicitly reopens that scope.

## Repository and branch

- Remastered repository: `sixtoast/Anime-nexus-remustered`
- Legacy audit repository: `sixtoast/animenexus-lan15`
- Work so far has been committed directly to the remastered repository's `main` branch as documentation-only checkpoints.
- No feature branch was created for this audit, so there is no outstanding branch to merge.
- Do not create branches for tiny documentation-only updates; use short-lived branches for isolated implementation work and merge them promptly.

## New source-level findings

The recommendation audit has been extended with:
- V3 taste cluster recency bug: `lastActive = Math.max(...timestamps, now)` prevents a cluster from becoming old/dormant.
- Dropped items can strengthen positive taste clusters because cluster membership uses the absolute value of interaction strength.
- Novelty tolerance uses weak proxies such as planning-list size, long completed series, generic detail opens and recommendation opens.
- Fatigue code reads impression/exposure events but discards them; saturation is mainly derived from recent shelf updates and behaviour events.
- Drop signatures infer aversion from dropped status without a reason.
- Identity resolution can coerce unknown provider sources to AniList and use a provider-native numeric ID as an AniList ID; unresolved identities can become `anilist:0`.
- Title-match identity mappings can populate a provider ID at confidence >= 0.95 even though title matches are defined as non-authoritative.
- Evaluation metric helpers are useful primitives, but existing tests cover arithmetic, not a leakage-safe chronological evaluation protocol.
- Fingerprint catalogue is localStorage + process memory, persists at most 400 entries and uses brute-force nearest-neighbour search.

See `2026-12-11-recommendation-r0-findings.md` for full details and decisions.

## Important implementation decisions

1. Do not port the current V3 ranker wholesale.
2. Preserve multi-interest and intent concepts, but rebuild evidence semantics.
3. Do not treat completion, browsing, planning, opens or unexplained drops as direct satisfaction evidence.
4. Separate explicit negative reasons from temporary timing/friction.
5. Canonical identity must be provider-neutral, unresolved-safe and conflict-aware.
6. Recommendation ranking must remain deterministic and not require paid AI inference.
7. No production scoring weights until candidate retrieval and a chronological benchmark exist.
8. Keep UI work paused by instruction; backend APIs should eventually serve the existing UI without dictating its visual design.

## Validation status

- Inspected legacy source files through GitHub.
- No source implementation was changed in either repository during this audit update.
- No UI file was modified.
- No local tests, typecheck, build or benchmark were run.
- GitHub code-search connector returned no indexed matches for several known function names, so the complete cross-repository call graph is not yet verified. Do not claim it is complete.

## Next backend-only task

Complete the remaining R0 call-site and candidate retrieval audit as far as the available repository inspection permits. Then create the first provider-neutral domain contracts and tests in the remastered repository, starting with canonical identity and unresolved provider IDs. Keep those contracts independent of Next.js, React and UI components.


## Progress update after identity contract work

- Recommendation R0 source-level audit is complete enough to begin typed domain foundations. Its findings are recorded in `2026-12-11-recommendation-r0-findings.md`; the remaining caveat is that exhaustive GitHub code-search call-site enumeration was unavailable and no real legacy benchmark has been executed.
- Added provider-neutral identity contracts in `lib/domain/anime-identity.ts`.
- Provider-only records now receive a Nexus-owned opaque canonical ID while explicitly reporting `mappingStatus: "provider-only"`. Cross-provider verification requires authoritative evidence; title matching cannot establish it.
- Resolved, unresolved and conflicted states are separate.
- Added eight identity test cases; the complete library test workflow reports 25 passed, 0 failed.
- Added `.github/workflows/library-tests.yml` to run library tests independently of the application typecheck.
- Merged PR #1 (identity contracts) and PR #2 (mapping-state correction). No outstanding feature branch from this identity work.
- The existing application quality workflow remains red because of the unchanged artwork type mismatch in `app/anime/[id]/page.tsx:83`. Do not change the UI under the current scope instruction.

## Next backend-only task

Implement a pure identity-resolution service and provider adapter boundary. It should:
1. resolve an observed provider identifier against existing identity assignments;
2. attach a cross-provider mapping only when its evidence is authoritative;
3. return a conflict rather than silently merging two existing canonical identities;
4. preserve title matches as provisional evidence only;
5. remain deterministic and independently testable before any persistence integration.

After that, define the recommendation request/profile/result contracts. Do not implement ranking weights until candidate recall and a real legacy baseline are measurable.


## Identity resolver milestone

- Added and merged a pure identity-resolution service in PR #5.
- Resolver uses only authoritative cross-provider mapping evidence as graph edges.
- Existing canonical assignments are reused only when the connected evidence component agrees.
- Competing canonical assignments return a conflict; no automatic merge occurs.
- Title matches remain attached provisional evidence and cannot expand the identity graph.
- Provider-only records receive a Nexus-owned canonical ID without an invented AniList ID.
- Dedicated library test suite now reports 32 passed, 0 failed.
- No UI files were changed.

## Next backend-only task

Define repository ports and an in-memory test adapter for identity persistence, then map AniList's explicit MAL cross-reference into the evidence model. Add tests for idempotent provider-ID lookup and conflicting provider assignments. Only after that should we connect other provider adapters. Keep the persistence implementation swappable so the free-first deployment/storage choice can be evaluated independently.


## AniList provider mapping milestone

- Added and merged PR #7: https://github.com/sixtoast/Anime-nexus-remustered/pull/7
- AniList's explicit `Media.idMal` is now translated into a MAL provider identifier plus provenance-bearing cross-reference evidence.
- The catalogue adapter no longer labels `anilist:<id>` as a Nexus canonical ID. It exposes `canonicalId: null` until a Nexus identity repository assigns a stable local ID, while retaining the AniList ID needed by the existing detail page.
- Missing MAL IDs remain absent; invalid IDs are rejected.
- Library tests now report 36 passed, 0 failed.
- All changes were backend/domain/documentation only. UI remains untouched.

## Next backend-only task

Create an identity repository port and an in-memory implementation for tests. Define atomic uniqueness behaviour for provider identifiers, idempotent canonical-ID lookup, conflict persistence and transaction boundaries. Then choose the $0-compatible persistent store separately; do not couple the domain resolver to a specific database SDK.
