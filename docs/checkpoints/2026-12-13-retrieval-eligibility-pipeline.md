# Retrieval-to-eligibility pipeline checkpoint — 2026-12-13

## Scope

Backend orchestration only. No UI, route, component, style, artwork or visual-layout files changed.

## Added

- `lib/recommendation-retrieval-eligibility.ts`
- `lib/recommendation-retrieval-eligibility.test.ts`

## Pipeline behaviour

- Calls the existing multi-channel candidate retrieval orchestrator.
- Applies the hard eligibility service to the retrieved candidate set before any future ranker.
- Preserves the original retrieval result, per-channel contributions, evidence references and diagnostics.
- Separates eligible, excluded and needs-evidence candidates while retaining their retrieval metadata.
- Returns deterministic reason counts for exclusions and missing hard-constraint evidence.
- Does not blend or compare scores across retrieval channels.
- Does not rank the eligible candidates; a ranker and list optimiser remain separate future stages.

## Metadata boundary

The current provider-neutral `ItemProfile` does not yet carry all eligibility metadata, particularly audio languages, dub status, and verified region/provider availability. The pipeline therefore accepts a separate catalogue-repository map of source-attributed eligibility records. Each non-null field must include provider/source, source field, source reference, observation/retrieval timestamps and freshness. Missing provenance and stale/unknown facts are downgraded to unknown. Missing records map to unknown facts, which become `needs-evidence` only when an active hard constraint requires them.

This is an explicit hydration port, not a fake default. The next integration step is to populate it from source-attributed catalogue records and availability adapters.

## Validation

Pending CI. No network calls or UI changes.

## Validation result

- PR #31: https://github.com/sixtoast/Anime-nexus-remustered/pull/31
- Dedicated domain/library workflow: **128 tests passed, 0 failed**, across seventeen suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the pre-existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No UI files changed.
