# Identity mapping semantics checkpoint — 2026-12-12

## Scope boundary
Backend/domain and tests only. No UI routes, pages, components, styles, artwork, artwork analysis or layout logic.

## Change
- A provider-only record can have a stable Nexus-owned canonical ID while its mapping status remains `provider-only`.
- `resolved` means the source record itself has a stable identity, not that every provider cross-reference is known.
- `cross-provider-verified` requires at least two provider namespaces and explicit authoritative mapping evidence linking the exact identifiers.
- A title-only match remains non-authoritative, even at a heuristic confidence of 0.99.
- `unresolved` is reserved for genuinely ambiguous/missing identity. Provider-only is a valid mapping-coverage state.

## Tests
- MAL-only identity without fabricated AniList ID.
- Title-match evidence rejected for verified cross-provider state.
- Independent provider cross-reference accepted.
- Provider-only shape restricted to one identifier.
- Conflict shape requires distinct identifiers.

## Validation
The dedicated library test workflow must pass on this branch before merge. The repository-wide typecheck has an independently confirmed pre-existing error in unchanged `app/anime/[id]/page.tsx:83`; no UI file may be modified to address it in this task.


## Merge and CI result

- Pull request #4 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/4
- Squash merge commit: `7e5e9c738131d781b237833803b9568f4851ab6b`.
- Dedicated GitHub Actions library test workflow passed: **25 passed, 0 failed**, including the identity mapping regression tests. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48886230661).
- The broader quality workflow still reports a Vercel failure tied to the known pre-existing type mismatch in unchanged `app/anime/[id]/page.tsx:83`. UI remains untouched.
- Feature branch was merged; no outstanding identity-mapping branch remains.
