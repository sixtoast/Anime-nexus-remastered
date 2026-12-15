# Non-writing production catalogue build preview — 2026-12-16

## Objective

Provide a safe dry-run stage that consumes the bounded collection output, reads one resolved identity snapshot and builds/validates the immutable schema-v3 catalogue generation without persisting or activating it.

## Planned implementation

1. Extract the existing one-read identity-assignment mapping and snapshot construction from `buildAndActivateProductionCatalogue` into a shared pure-build orchestration helper.
2. Add `previewProductionCatalogue` accepting records, coverage, an identity repository and optional creation timestamp.
3. Return the content-addressed snapshot, build diagnostics, generation ID/hash, identity revision and explicit bounded/truncated coverage diagnostics.
4. Ensure the preview API has no catalogue repository dependency and cannot persist or activate.
5. Refactor the existing build-and-activate orchestration to use the shared helper without changing its persistence/CAS order.
6. Test that preview reads identities exactly once, builds a valid generation, reports unresolved/adult exclusions and bounded coverage, and never invokes any persistence or activation dependency.
7. Update architecture docs and this checkpoint.

## Safety boundaries

- No UI or route changes.
- Preview is non-writing: no identity mutations, generation persistence, activation, migration or scheduling.
- Do not apply database migrations or invoke the preview against production unless separately approved.
- The identity revision remains attached to the preview snapshot; later activation must still use the existing identity-revision and active-pointer CAS checks.
- No scoring weights, benchmark labels or paid APIs.

## Acceptance criteria

- Preview returns a snapshot that passes `validateProductionCatalogueSnapshot`.
- One consistent resolved-identity batch is used for all records.
- The API has no persistence/activation dependency.
- Existing build-and-activate orchestration semantics and tests remain unchanged.
- Library suite passes; quality has no new backend TypeScript errors beyond the known UI baseline issue.
