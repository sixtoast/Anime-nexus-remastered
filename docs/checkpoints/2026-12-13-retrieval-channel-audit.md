# Retrieval channel audit checkpoint — 2026-12-13

## Scope

Backend retrieval, evaluation and benchmark packet integration only. No UI changes and no live provider requests.

## Changed

- `lib/recommendation-retrieval.ts` now retains pre-quota and post-quota candidate ID sets for each channel, separately from final global admissions.
- Channel diagnostics distinguish observed candidate count, quota drops, global drops and bounded-scan warnings.
- Local channels scan up to 500 candidates; preference-profile retrieval scans up to 5,000. Reaching a scan cap sets `sourceTruncated`; additional candidates may exist.
- `lib/candidate-recall-evaluation.ts` now reports recall before channel quotas, after channel quotas and after global admission. It also reports relevant losses at both stages, channel-exclusive contribution, and pre-quota channel overlap.
- `lib/recommendation-benchmark-packet.ts` can now build blinded review packets directly from retrieval channel outputs. It pools pre-quota candidates and keeps channel audit details in the private sidecar.
- Existing packet generation from manually supplied source sets remains supported.

## Measurement safeguards

- Overall recall remains based on final admitted candidates.
- Channel recall before quotas uses the observed pre-quota sets.
- Quota-dropped counts are lower bounds when a bounded source scan is marked truncated.
- Legacy retrieval results without channel sidecars remain readable, but cannot report stage-specific losses.
- Reviewer packets never include channel, score, rank, popularity, catalogue links or provenance.
- Query anchors are excluded from all candidate channels and counted separately.
- No Recall@K/MRR is calculated from retrieval admission order.

## Validation

- PR #41: https://github.com/sixtoast/Anime-nexus-remustered/pull/41
- Dedicated domain/library workflow: **169 tests passed, 0 failed**, across 24 suites.
- Artwork analysis and layout-selector tests passed.
- Application type-check remains blocked only by the pre-existing ArtworkResolution mismatch in untouched app/anime/[id]/page.tsx:83; build was skipped.
- Vercel preview is unavailable because the free daily deployment limit was reached; no UI files changed and no deployment is required.
- New tests cover channel sidecars, quota/global-cap loss separation, bounded-scan diagnostics, anchor exclusion and reviewer-safe packet generation from retrieval results.

## Merge result

- PR #41 merged into `main` using squash commit `e8ebfcd8d4a1dd8bd251570224bf3156d46ea393`.
- The feature branch was reset to the merged `main` commit after merge, leaving no forward/behind drift.
