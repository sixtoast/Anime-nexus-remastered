# Bounded catalogue collection-to-preview pipeline — 2026-12-16

## Objective

Provide one non-writing composition step that takes bounded AniList discovery, exact-ID hydration, a single resolved-identity snapshot and immutable schema-v3 snapshot validation through to one preview result. This makes the safe preview path executable as one testable unit without introducing persistence or activation.

## Implementation

- Added `lib/bounded-production-catalogue-preview.ts` with `previewBoundedProductionCatalogue()`.
- It composes `collectBoundedProductionCatalogue()` with `previewProductionCatalogue()`, passing only exact-ID rehydrated records and the collector's reconciled coverage manifest into the builder.
- The result exposes `previewOnly: true`, the validated schema-v3 preview and collection diagnostics.
- The input accepts only collection dependencies and a read-only identity repository. There is no catalogue repository, persistence, activation, migration or scheduler dependency.
- Discovery/hydration failure short-circuits before identity resolution; identity failure returns no preview.
- Added tests for successful end-to-end composition, exact hydrated IDs, coverage propagation, duplicate observations, truncated windows and failure short-circuit.
- Updated `docs/RECOMMENDATION_ENGINE_SPEC.md`.

## Safety boundaries

- No UI, HTTP route or scheduler.
- No DB writes, generation persistence, activation or migrations.
- Identity repository is read-only and injected.
- No claim that bounded windows represent the complete AniList catalogue.
- No paid APIs, model inference, scorer weights or benchmark labels.

## Validation

The first CI run found test fixture expectations using numeric provider IDs where the identity contract uses strings. The fixture assertion was corrected. Exact-head validation is recorded below.
