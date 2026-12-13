# Benchmark provider-anchor resolution checkpoint — 2026-12-13

## Scope

Make offline benchmark query fixtures easier to author without weakening benchmark identity boundaries.

## Changes

- Offline benchmark fixtures may now use either canonical benchmark anchor IDs or AniList provider IDs.
- Provider IDs are resolved against the exact frozen snapshot into benchmark-only canonical IDs before retrieval and packet generation.
- Supplying both ID forms for the same query or request is rejected.
- Unknown, malformed or out-of-snapshot provider IDs are rejected.
- Query metadata anchors and retrieval request anchors must still resolve to the same canonical ID set.
- Reviewer packets and retrieval continue to use benchmark-only canonical IDs; provider IDs do not leak into reviewer-facing output.

## Validation

Pending CI.
