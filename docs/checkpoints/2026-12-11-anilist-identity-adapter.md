# AniList identity adapter checkpoint — 2026-12-11

## Scope

Backend/domain only. No UI, route, component, styling, artwork or visual-layout files changed.

## Branch

`backend/anilist-identity-adapter`, based on current `main`.

## Files changed

- `lib/domain/anilist-identity.ts`
  - Maps AniList's explicit `Media.idMal` field into a provider-cross-reference evidence record.
  - Produces an AniList provider identifier for every valid media record.
  - Produces a MAL provider identifier and authoritative mapping evidence only when `idMal` is present.
  - Rejects invalid IDs/timestamps; never substitutes `0`.
- `lib/anilist-identity.test.ts`
  - Four cases: valid cross-reference, missing MAL ID, invalid IDs and invalid timestamps.
- `lib/anime-catalogue.ts`
  - Exposes provider identifiers, mapping evidence and mapping status in `AnimeDetailRecord.identity`.
  - Stops labelling `anilist:<id>` as a Nexus canonical ID. `canonicalId` is now explicitly `null` until the identity repository assigns a Nexus-owned ID.
  - Retains `anilistId` and `malId` for existing backend consumers. The current detail page uses `anilistId`; no UI code was modified.

## Design decisions

1. AniList's explicit MAL cross-reference is treated as provider evidence, not as the canonical ID itself.
2. A missing MAL ID remains missing; it is not converted to zero or guessed.
3. Mapping evidence carries the source field and observation timestamp.
4. The catalogue adapter does not mint or persist canonical IDs; that responsibility belongs to the identity repository.
5. This adapter is deterministic and has no network calls of its own.

## Validation

- PR test workflow pending at checkpoint creation.
- The repository's application quality workflow still has the documented unrelated artwork type mismatch in `app/anime/[id]/page.tsx:83`; no UI fix is included.

## Next

After tests pass, merge. Then define the identity repository port and an in-memory test implementation. Persistence can be selected later without changing the resolver or provider adapters.


## Merge and validation update

- PR #7 merged into `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/7
- Squash merge commit: `f81b6db049ddee14c6a1e7a9b126e44236c0b075`.
- Dedicated library tests passed: **36 passed, 0 failed**, including all four AniList identity adapter cases. [View run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48886945298).
- The separate application quality workflow continues to fail on the known unchanged artwork typing issue in `app/anime/[id]/page.tsx:83`; no UI files were changed.
- PR changed four files: this checkpoint, the AniList evidence adapter, its tests and the catalogue adapter. No UI files changed.
