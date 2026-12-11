# Identity mapping semantics checkpoint — 2026-12-12

## Scope boundary

Backend/domain and tests only. Do not touch UI routes, pages, components, styles, artwork, artwork analysis or layout logic.

## Change

Refine `lib/domain/anime-identity.ts`:

- A provider-only record can have a stable Nexus-owned canonical ID while its mapping status remains `provider-only`.
- `resolved` now means the source record itself has a stable identity, not that every provider cross-reference is known.
- `cross-provider-verified` requires at least two provider namespaces and explicit authoritative mapping evidence linking the exact identifiers.
- A title-only match remains non-authoritative, even at a heuristic confidence of 0.99.
- Remove `provider-id-only` from unresolved reasons. Unresolved is for genuinely ambiguous/missing identity; provider-only is a valid mapping-coverage state.

## Tests

Extend `lib/anime-identity.test.ts` for:
- MAL-only identity with no fabricated AniList identifier;
- title-match evidence rejected for verified cross-provider state;
- independent provider cross-reference accepted;
- provider-only shape restricted to exactly one identifier;
- conflict shape requires distinct identifiers.

## Validation

Tests/typecheck must be run in GitHub Actions before merge. No UI modifications permitted. This branch is based on the current main checkpoint commit.
