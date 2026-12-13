# Shared feature evidence fusion checkpoint — 2026-12-13

## Scope

Backend-only recommender work. No UI pages, routes, components, styles, artwork or visual-layout files changed.

## Added

- `lib/feature-evidence-summary.ts`
- `lib/feature-evidence-summary.test.ts`
- `docs/FEATURE_EVIDENCE_SUMMARY.md`

## Changed

- `lib/local-anime-index.ts` now consumes the shared feature summary and exposes value, confidence, coverage, disagreement, source references and evidence counts in feature postings.
- `lib/preference-matching.ts` now consumes the same shared summary rather than maintaining a second aggregation implementation.
- Local-index and preference-matching tests cover weighted aggregation and repeated source-reference deduplication.

## Evidence rules

- Combine distinct source references using confidence × coverage weights.
- Keep coverage conservative using the maximum source coverage, never a sum.
- Compute and expose weighted mean absolute deviation as disagreement.
- Treat repeated observations with the same source reference as one source and retain only the newest observation.
- Do not turn disagreement into a confidence multiplier or arbitrary ranking penalty before benchmark calibration.
- Preserve each consumer's source eligibility policy.

## Why this matters

Retrieval and matching previously had separate aggregation implementations. Shared logic prevents them from disagreeing about a candidate's feature value, confidence, coverage or source disagreement. Repeated refreshes from one source can no longer masquerade as multiple independent observations.

## Validation

- PR #37: https://github.com/sixtoast/Anime-nexus-remustered/pull/37
- Dedicated domain/library workflow: **153 tests passed, 0 failed**, across 21 suites.
- Quality workflow: local artwork analysis and layout-selector tests passed. Application type-check then failed only on the pre-existing `ArtworkResolution` mismatch in untouched `app/anime/[id]/page.tsx:83`; build was skipped.
- Vercel status reported its build-rate limit, so no deployment was performed. This backend change does not require a UI deployment.
- No live provider calls or catalogue refreshes were performed. No UI files changed.

## Merge result

- PR #37 merged into `main` using squash commit `1eda213776d10bbbd6e94497834778eef8443529`.
- The feature branch was reset to the merged `main` commit after merge, leaving no forward/behind drift.
