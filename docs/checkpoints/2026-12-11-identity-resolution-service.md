# Identity resolution service checkpoint — 2026-12-11

## Scope

Backend/domain only. No UI, route, component, styling, artwork or visual-layout files changed.

## Branch

`backend/identity-resolution-service`, based on current `main`.

## Files changed

- `lib/domain/anime-identity.ts`
  - Conflict records now preserve the competing identifier-to-canonical-ID assignments, including the case where one provider ID is attached to two different canonical IDs.
- `lib/domain/anime-identity-resolver.ts`
  - Pure deterministic resolver for one observed provider identifier.
  - Builds a connected component only from authoritative cross-provider evidence.
  - Reuses an existing canonical ID when all relevant assignments agree.
  - Creates a provider-only canonical record when no cross-provider evidence exists.
  - Creates a cross-provider-verified record only when authoritative evidence connects distinct providers.
  - Returns an explicit conflict when the connected component points to multiple canonical IDs.
  - Preserves provisional title-match evidence without traversing it or using it to merge records.
  - Ignores unrelated evidence and assignments.
- `lib/anime-identity-resolver.test.ts`
  - Seven cases covering provider-only creation, verified mapping, existing ID reuse, competing canonical IDs, duplicate provider-ID conflict, title-match non-merge and unrelated evidence.

## Design constraints

1. Resolver is pure: no provider network calls, database, filesystem, React or Next.js imports.
2. Provider-native IDs stay namespaced.
3. A new opaque canonical ID is supplied by the caller; the resolver does not invent randomness or persist records.
4. Conflicts are returned for review; no automatic canonical merges occur.
5. Title-only matches are preserved as provisional evidence, never as graph edges.

## Validation

- Test cases are authored for the existing Node 22 test runner.
- PR validation is pending at checkpoint creation.
- Application typecheck remains blocked by the unrelated existing artwork typing issue at `app/anime/[id]/page.tsx:83`. UI remains untouched.

## Next

After CI passes, merge this short-lived branch. Then add repository/persistence ports and provider adapter mapping (AniList's MAL ID field, plus other provider cross-references) without binding the resolver to a particular database.


## Merge and validation update

- PR #5 merged into `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/5
- Squash merge commit: `40fa74903f7a09d65701e47d9c537079e8e9fcbf`.
- Dedicated library tests passed: **32 passed, 0 failed**, including all seven resolver cases. [View run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48886360820).
- The separate application quality workflow still fails at the known unchanged artwork type error in `app/anime/[id]/page.tsx:83`; it is not part of this PR and was not modified.
- PR changed five files: the identity contract, resolver, two test files and this checkpoint. No UI files changed.
