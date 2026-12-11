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
