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


## Implementation on feature branch

- Extracted the one-read identity mapping and schema-v3 snapshot construction into a shared `buildFromIdentitySnapshot()` helper.
- Added `previewProductionCatalogue()`, which returns a validated content-addressed snapshot, `previewOnly: true`, identity revision, generation ID/hash, build diagnostics and configured-window truncation counts.
- The preview input requires only records, coverage and a read-only identity repository. It has no catalogue repository dependency and no persistence/activation code path.
- Refactored `buildAndActivateProductionCatalogue()` to use the shared build helper while retaining the existing persist → read active pointer → CAS activate order.
- Added tests for validated preview output, exactly one identity read, no activation field/dependency, adult/unresolved exclusions and truncated-window diagnostics.
- Updated `docs/RECOMMENDATION_ENGINE_SPEC.md`.

## Validation

Pending exact-head CI. No production database operation has been performed.


## Final validation and merge

- PR #129 merged by squash into `main` as `cdfda59547d8477ddb5871643ddb5d8795bb8126`.
- Exact tested PR head: `09ea81b68e17d1624984999ab17d25142142a92b`.
- Domain/library workflow run `49663935633`: **440/440 passed**, 0 failed.
- Quality workflow run `49663935792`: artwork analysis and artwork layout selector passed; type-check failed only on the known unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing). No new backend TypeScript errors were reported; application build skipped because the type-check failed.
- Vercel deployment status remains rate-limited for 24 hours; this is separate from GitHub Actions validation.
- No UI, route, database migration application, database write, catalogue persistence/activation or scheduled job occurred.
