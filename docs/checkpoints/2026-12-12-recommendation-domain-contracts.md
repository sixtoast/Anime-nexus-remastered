# Recommendation domain contracts checkpoint — 2026-12-12

## Scope boundary

Backend/domain contracts and tests only. Do not modify UI pages, routes, components, styles, artwork, artwork-analysis or visual-layout code.

## Added

- `lib/domain/recommendation.ts`
- `lib/recommendation-domain.test.ts`

## Contracts introduced

1. Controlled feature taxonomy across narrative, emotional, experience, relationship and production dimensions.
2. Interpreted feature values are discriminated as scaled, categorical or boolean.
3. Every interpreted feature observation carries confidence, coverage, source, source reference, observation timestamp and rule version. Confidence and coverage are deliberately separate.
4. Observed catalogue facts remain separate from interpreted features.
5. Anime relationships use canonical target IDs and explicit relationship types, source provenance, confidence and conflict state.
6. Preference events distinguish explicit like/dislike/rating, reason-coded feedback, save intent, consumption, exposure, temporary suppression and library correction.
7. Completion/progress/start are consumption evidence, not automatic satisfaction. Impressions and opens are exposure, not negative feedback. An unexplained drop is unknown; a reason-coded drop is negative evidence.
8. Explicit ratings retain their declared scale and are not converted to positive/negative polarity without a separately calibrated policy.
9. User preference profile supports stable, recent and session evidence, concurrent clusters and per-dimension coverage.
10. Recommendation tasks and hard constraints are typed. Title-similarity and because-you-liked requests require canonical anchor IDs. Hard constraints are validated rather than silently softened.

## Validation added

- confidence/coverage bounds and scaled feature bounds;
- feature-to-dimension taxonomy membership;
- explicit rating scale validation;
- source-event semantics and direction conflict checks;
- unexplained versus reason-coded drop semantics;
- task anchor requirements;
- hard constraint and request limit validation.

## Important non-goals

- No ranking weights or scoring algorithm yet.
- No outcome probability or calibrated satisfaction model.
- No provider calls, persistence or candidate retrieval implementation.
- No AI or embedding dependency.
- No UI integration.

## Validation status

Run the dedicated GitHub Actions library test workflow and review its result before merge. The whole-app typecheck has a separately documented pre-existing error in the unchanged anime detail page; do not modify UI to address it within this task.


## Merge and validation result

- Pull request #8 merged to `main`: https://github.com/sixtoast/Anime-nexus-remustered/pull/8
- Squash merge commit: `0ed5d33ea686b19898b249b6be49e71646dfdf0e`.
- Dedicated library test workflow passed: **41 tests passed, 0 failed** (three suites), including the new recommendation-domain tests. [Workflow run](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/48886974806).
- The broader quality workflow passed artwork-analysis and layout-selector tests, then stopped at the existing TypeScript error in unchanged `app/anime/[id]/page.tsx:83`. This is the previously documented UI error; it was not changed.
- The initial feature branch fell three commits behind while the identity-resolution service was merged. It was closed and recreated from the latest main before PR #8. The merged branch was ahead by three and behind by zero at merge time.
- No outstanding branch remains for this contract change.

## Next R1 work

Add profile/item contract invariants and pure preference-evidence aggregation utilities with tests. Do not choose recommendation score weights or build the ranker until the retrieval and chronological benchmark work is ready.
