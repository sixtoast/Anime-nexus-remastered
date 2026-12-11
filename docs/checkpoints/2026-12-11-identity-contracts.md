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

- Files were committed to the feature branch.
- Test cases were authored for Node's built-in test runner.
- The connected GitHub workflow did not provide a local execution environment here; tests and typecheck have **not** been run. Do not claim they pass.
- Before merge, inspect the branch diff and CI status. If CI is unavailable, merge only with the validation limitation recorded.

## Next

After review/merge, add catalogue/provider mapping adapters that translate provider records into these contracts. Keep identity resolution separate from the AniList catalogue adapter and keep all UI untouched.
