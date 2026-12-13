# Offline benchmark execution workflow checkpoint — 2026-12-13

## Goal

Make the authored 14-query benchmark executable in a clean Node 22 environment without requiring a local checkout or committing generated catalogue/retrieval data.

## Change

- Added a manually triggered GitHub Actions workflow at `.github/workflows/offline-recommendation-benchmark.yml`.
- Uses the existing AniList exporter with the seven exact anchor IDs and a bounded catalogue depth (1–20 pages per slice; default 10).
- Runs the existing suite compiler and offline retrieval benchmark; no UI, production user profiles, paid inference or ranking-weight changes.
- Uploads the frozen public catalogue, prepared synthetic run file, aggregate manifest and blinded reviewer-pool packets for seven days.
- Deliberately excludes private retrieval results, scores, channel diagnostics and provenance sidecars from uploaded artifacts.
- Uses read-only repository permissions and no secrets; the only network request is to the public AniList GraphQL API.
- Workflow is manual-only to avoid consuming free Actions minutes unexpectedly.

## How to execute

1. Open GitHub Actions in the repository.
2. Select **Offline recommendation benchmark**.
3. Select **Run workflow**, leave catalogue depth at 10, and start it.
4. When complete, download the `anime-nexus-offline-benchmark-<run-id>` artifact.
5. Review the manifest and blinded reviewer pools; do not tune weights until human relevance annotations are completed.

## Validation

Pending pull-request CI and a manual workflow dispatch. This checkpoint does not claim that a live AniList export or benchmark run has already occurred.
