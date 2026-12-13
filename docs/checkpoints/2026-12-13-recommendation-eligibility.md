# Recommendation eligibility filter checkpoint — 2026-12-13

## Scope

Backend-only hard eligibility service. No UI, routes, components, styles, artwork or visual-layout files changed.

## Added

- `lib/recommendation-eligibility.ts`
- `lib/recommendation-eligibility.test.ts`

## Behaviour

- Separates hard eligibility from relevance ranking.
- Applies explicit user-state suppressions: blocked, hidden, already seen, in progress and active `not-now` deferrals.
- `not-now` is time-bounded; expired deferrals no longer suppress a title.
- Already-seen and in-progress states are library/suppression state, not negative taste evidence.
- Ordinary explicit dislikes are not hard exclusions; only an explicit block is.
- Applies format, episode count, runtime, release-year, language, dub, excluded-content-tag and verified availability constraints.
- Missing data for an active hard constraint produces `needs-evidence` with a field-specific reason, never a fabricated pass or a fabricated mismatch.
- Fresh availability evidence is required. A provider is declared unavailable only when every requested provider has fresh negative evidence; partial or stale coverage remains unknown.
- Preserves candidate input order and rejects duplicate candidate IDs.

## Outcome contract

- `eligible`: no suppression, no failed hard constraint, and no unknown required facts.
- `excluded`: an explicit user suppression or a demonstrable hard-constraint violation.
- `needs-evidence`: no known exclusion, but at least one hard constraint cannot be verified.

Only `eligible` candidates should flow to ranking. The caller can separately expose or resolve `needs-evidence` candidates; they must not be treated as eligible by default.

## Validation

Pending CI. The service is pure and deterministic; no provider calls or UI changes.

## Validation result

- PR #30: https://github.com/sixtoast/Anime-nexus-remustered/pull/30
- Dedicated domain/library workflow: **125 tests passed, 0 failed**, across sixteen suites.
- Quality workflow: artwork analysis and layout-selector tests passed. Type-check reports only the pre-existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- No UI files changed.
