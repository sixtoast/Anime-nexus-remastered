# Immutable production catalogue snapshots — 2026-12-15

## Scope

Create the deterministic, validated production catalogue generation boundary between resolved live provider records and the existing provider-neutral LocalAnimeIndex. This phase defines the immutable payload and its validation; persistence and atomic activation remain a separate follow-up.

## Data and identity boundaries

- Inputs are live AnimeDetailRecord values plus an explicit map of resolved Nexus identities and the identity repository revision observed by the caller.
- The builder uses buildProductionItemProfile; it does not import benchmark snapshot/profile code or benchmarkEntityId.
- Records with adult status true or unknown are excluded and counted.
- Records without a resolved identity are excluded and counted.
- Duplicate AniList source records and duplicate canonical profile assignments are rejected.
- Profiles are canonicalised and sorted before hashing.

## Immutability and reproducibility

- SHA-256 content hash covers schema version, identity revision, profile count and canonical profile payload.
- Generation ID is derived from the content hash.
- Created-at timestamp is metadata and does not alter the content identity.
- The returned payload is deeply frozen.
- Validation checks schema, source, canonical ISO timestamp, identity revision, profile count, canonical ID ordering/uniqueness, hash and generation ID.
- LocalAnimeIndex can only be created through a validating snapshot factory.

## Deliberately not included

- No database writes or active-generation pointer.
- No automatic provider crawling or identity creation.
- No UI/API route changes.
- No benchmark profile IDs or ranking-weight changes.
- No recommendation index activation.

## Next

Validate library tests and inspect type-check results. Follow with a persistence repository for immutable generation payloads and an atomic compare-and-swap active-generation pointer, bound to identity revision so a generation cannot silently activate against a changed identity catalogue.

## CI follow-up

- First CI attempt found one failing test fixture: the duplicate-canonical-assignment case reused an identity whose AniList provider identifier belonged to the first record. The production adapter correctly rejected that invalid provider-to-identity pairing before the duplicate canonical guard could run.
- Corrected the fixture so the second record has its own AniList provider identifier while sharing the first record's canonical ID. This now exercises the intended duplicate canonical assignment rejection.
- Corrective test commit: `3f43288109e0478fd0a806d2734070692f01b5c2`.
- Re-running both library and quality workflows; merge remains blocked until the library suite passes and quality logs are checked for unrelated baseline issues.
