# Anime identity contract checkpoint — 2026-12-11

## Scope

Backend/domain only. No UI, route, component, styling, artwork or visual-layout files changed.

## Branch

`backend/anime-identity-contracts`, based on `main`.

## Files added

- `lib/domain/anime-identity.ts`
  - provider-neutral provider identifier type;
  - opaque Nexus-owned canonical anime ID;
  - resolved, unresolved and conflicted identity states as a discriminated union;
  - mapping evidence with confidence and timestamps;
  - title-match evidence is never authoritative, regardless of its heuristic confidence;
  - validation helpers reject empty IDs, invalid numeric provider IDs, invalid confidence and invalid timestamps.
- `lib/anime-identity.test.ts`
  - canonical ID validation;
  - provider namespace separation;
  - unresolved MAL-only identity;
  - title-match non-authority;
  - mapping evidence validation;
  - resolved/conflicted state invariants.

## Design decisions

1. A provider-native numeric ID is never assumed to belong to another provider.
2. A provider-only import can be represented without fabricating an AniList ID.
3. A canonical ID is Nexus-owned and opaque; provider IDs are attached references.
4. Mapping confidence and mapping authority are distinct. A high title-match score cannot silently promote a provider mapping.
5. Conflicts are explicit and cannot carry a canonical ID until resolved.
6. This is a contract layer only. No migration of legacy data, provider resolution network calls, persistence or UI integration is included.

## Validation

- Pull request #1 was merged into `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/1
- Squash merge commit: `76e8e0a13568da9083411d9b108add97e6945c11`.
- The PR changed exactly three files: this checkpoint, the domain contract and its test. No UI files changed.
- Vercel production build compiled the project, then failed during TypeScript checking at the unchanged `app/anime/[id]/page.tsx:83` artwork resolution type. The same file has the identical blob SHA on the PR base branch, confirming this failure is not introduced by the identity branch. Per the user's instruction, that UI file was left untouched.
- The build log reported no identity-contract TypeScript errors before stopping, but the full build did not pass.
- Added `.github/workflows/library-tests.yml` so library tests run independently of the application typecheck. The workflow installs with `npm install --no-package-lock` because this repository currently has no lockfile.
- GitHub Actions run `48885399767` completed successfully: **25 tests passed, 0 failed**, including all 8 anime identity contract tests. [View test run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48885399767).
- The existing quality workflow still fails at `app/anime/[id]/page.tsx:83` with the same `ArtworkResolution` type mismatch. It is outside this change and was deliberately not modified. Its earlier artwork-analysis and library test steps passed.

## Next

After review/merge, add catalogue/provider mapping adapters that translate provider records into these contracts. Keep identity resolution separate from the AniList catalogue adapter and keep all UI untouched.


## Follow-up semantic correction

A provider-only record is a valid entity record, not an unresolved identity. A MAL ID can uniquely identify a MAL record even when no AniList cross-reference is known.

The contract now distinguishes:
- `resolved + mappingStatus: provider-only`: Nexus has assigned an opaque canonical ID to one uniquely identified provider record; no cross-provider equivalence is claimed.
- `resolved + mappingStatus: cross-provider-verified`: at least two provider namespaces are connected by authoritative mapping evidence.
- `unresolved`: no stable identity can be established (e.g. ambiguous title or missing provider ID).
- `conflicted`: evidence points to competing provider identities and requires resolution.

The factory enforces the distinction: provider-only records contain exactly one provider identifier; cross-provider-verified records require authoritative evidence connecting distinct providers. Title-only matches cannot satisfy that requirement.


## Follow-up merge and validation

- The provider-only versus cross-provider mapping correction was merged in PR #2: https://github.com/sixtoast/Anime-nexus-remustered/pull/2
- Merge commit: `ed30f56f11e0f254ea7e4e2d37cb4fbcb60650d6`.
- The PR's dedicated library test workflow passed: **25 tests passed, 0 failed**, including the corrected provider-only identity and cross-provider evidence tests. [View run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48885850963).
- The application quality workflow still fails only at the known untouched artwork typing error in `app/anime/[id]/page.tsx:83`. Artwork-analysis and visual-layout tests passed before typechecking stopped the job.
- PR #2 changed only this checkpoint, `lib/domain/anime-identity.ts` and `lib/anime-identity.test.ts`. No UI files changed.
