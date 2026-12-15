# Production ItemProfile adapter — 2026-12-15

## Scope

Introduce a production-only adapter from the live AniList detail record to the recommendation domain's ItemProfile. This does not wire a route, modify the UI, write identity records, or tune ranking weights.

## Identity boundary

- Requires a ResolvedAnimeIdentity supplied by the identity repository.
- Verifies that the identity contains the exact AniList provider ID of the source record.
- Uses only the Nexus-owned canonical ID from that resolved identity.
- Does not import or reuse benchmark profile builders or synthetic benchmark entity IDs.
- Relationship edges are emitted only when the related AniList ID has an already-resolved canonical ID in the caller-provided map.

## Evidence mapping

- Emits title, synopsis, format, status, genres, safe tags, release year, episode count and episode duration as provenance-bearing catalogue facts.
- Emits only explicitly mapped genre/tag feature observations with a versioned rule identifier.
- Filters tags unless adult and both spoiler flags are explicitly false and the rank meets the configured relevance floor.
- Rejects records where adult status is true or unknown.
- Does not infer dub, audio language, streaming availability, or other unsupported eligibility facts.

## Tests

Covers production canonical identity use, controlled feature mapping/provenance, resolved-only relationship linking, mismatched identity rejection, and adult/unknown-adult rejection.

## Validation history

- Initial PR CI identified a real normalisation defect: the whitespace character class was double-escaped, so multi-word provider tags did not match the controlled feature map.
- Corrected the expression to use the same Unicode-normalised whitespace folding as the benchmark adapter (`/[\\s_-]+/g`).
- The initial run had 346 passing tests and one failing assertion for the `friends to lovers` mapping. The failure was not waived or hidden.
- A new library and quality workflow run was started against the fix (commit `d4afac33e7a463a4ffe3786278277a4ffc347986`); results were pending at checkpoint update.

## Next

Confirm both library and quality CI pass. Review type-check/build results, then merge this isolated backend change and reset the branch to main. Next build an immutable production catalogue snapshot/index lifecycle; do not connect the recommendation UI or tune scoring before human-labelled benchmark evaluation.
