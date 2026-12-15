# Bounded catalogue collection-to-preview pipeline — 2026-12-16

## Objective

Provide one non-writing composition step that takes bounded AniList discovery, exact-ID hydration, a single resolved-identity snapshot and immutable schema-v3 snapshot validation through to one preview result. This makes the safe preview path executable as one testable unit without introducing persistence or activation.

## Current components

- `collectBoundedProductionCatalogue()` performs bounded multi-slice AniList discovery, deduplicates provider IDs, rehydrates exact IDs and returns an honest coverage manifest.
- `previewProductionCatalogue()` reads one resolved identity snapshot, constructs and validates the immutable schema-v3 generation, and reports bounded/truncated windows.
- Both are individually pure with respect to production persistence; no single adapter currently composes them.

## Planned implementation

1. Add `previewBoundedProductionCatalogue()` as an async composition boundary over the existing collector and preview builder.
2. Inject all external dependencies: discovery source, exact-ID hydrator (optional), sleep/clock controls, and read-only identity repository.
3. Return the validated preview snapshot plus collection diagnostics and build diagnostics; do not return raw discovery-page records as the catalogue source of truth.
4. Preserve the collector's exact-ID hydration output and coverage manifest as the only inputs to preview.
5. Ensure collection failure stops before identity reads; identity/snapshot failure returns no preview result.
6. Keep catalogue repository, persistence, activation, migrations and scheduler entirely absent from the input and implementation.
7. Test successful end-to-end composition, exact-ID records, coverage propagation, truncated-window reporting, collector failure short-circuit and one identity read.
8. Update architecture/checkpoint docs and run exact-head CI.

## Safety boundaries

- No UI, HTTP route or scheduler.
- No DB writes, generation persistence, activation or migrations.
- Identity repository is read-only and injected.
- No claim that bounded windows represent the complete AniList catalogue.
- No paid APIs, model inference, scorer weights or benchmark labels.

## Acceptance criteria

- A single call composes bounded discovery + exact hydration + one identity snapshot + schema-v3 validation.
- Preview result is explicitly `previewOnly: true`.
- No catalogue persistence/activation dependency exists.
- All tests pass; quality has no new backend TypeScript errors beyond the known UI baseline.


## Implementation

- Added `lib/bounded-production-catalogue-preview.ts` with `previewBoundedProductionCatalogue()`.
- It composes `collectBoundedProductionCatalogue()` with `previewProductionCatalogue()`, passing only exact-ID rehydrated records and the collector's reconciled coverage manifest into the builder.
- The result exposes `previewOnly: true`, the validated schema-v3 preview and collection diagnostics.
- The input accepts only the collection dependencies and a read-only identity repository. There is no catalogue repository, persistence, activation, migration or scheduler dependency.
- Discovery/hydration failure short-circuits before identity resolution; identity failure returns no preview.
- Added tests for successful end-to-end composition, exact hydrated IDs, coverage propagation, duplicate observations, truncated windows and failure short-circuit.
- Updated `docs/RECOMMENDATION_ENGINE_SPEC.md`.

## Validation

Pending exact-head CI.
