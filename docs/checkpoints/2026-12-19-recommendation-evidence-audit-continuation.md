# Recommendation evidence audit continuation

Date: 2026-12-19
Branch: `audit/synopsis-shadow-precision`
Base: `main`

## Context and priority

Continue the previously agreed recommendation-quality work before changing production recommendation weights or resuming large UI expansion. The current work is limited to validating the synopsis-derived feature evidence layer; recommendation retrieval, scoring, ranking and list optimisation remain unchanged.

## Source corrections

A source inspection found four literal escaped-newline sequences in `lib/synopsis-feature-adjudication.ts`. They were replaced with actual source line breaks.

A subsequent Vercel preview build exposed a TypeScript error in `lib/synopsis-feature-adjudication.test.ts`: the test fixture used `Object.fromEntries`, whose inferred string-indexed type did not satisfy the required mapped feature record when spread into reviewer annotations. The fixture is now explicitly typed as `SynopsisFeatureReviewerFile["annotations"][number]["features"]`.

The latest correction is committed as `c6a9152c9c97ec83670ba996fe46df40395db26a`. A new Vercel/CircleCI result is required before treating the fix as verified.

## Existing adjudication design retained

- 24 blinded cases: all 12 rule-positive cases plus 12 rank-stratified controls.
- Two independent reviewers; every yes judgement requires an evidence span.
- Per-feature exact agreement and nominal Cohen's kappa.
- Rule-positive validity requires both reviewers to mark yes; disagreement and unclear labels remain visible.
- Control both-yes cases are leads for further rule-coverage investigation, not a recall estimate.
- No production ranking, retrieval or scoring changes.

## Verification status

- GitHub source read-back: passed for previous corrections.
- Previous Vercel preview build: failed during TypeScript checking with two fixture typing errors in `lib/synopsis-feature-adjudication.test.ts`.
- Fixture typing correction committed: pending remote validation.
- Typecheck, focused tests, full visual suite and build: not yet confirmed passing.

## CI wiring and observed failures

The branch contains `.circleci/config.yml` with Node 22 validation steps: dependency installation, typecheck, `test:visual`, and production build.

Gmail notifications and GitHub commit status confirmed:
- CircleCI validation failed for commits `3a115de` and `8e9ffe2`.
- Vercel preview builds failed for the recent branch commits.
- Vercel build logs for `8e9ffe2` show Next.js compilation succeeded, then TypeScript checking failed on the two fixture typing errors above.
- The CircleCI email body did not expose detailed job output through Gmail; inspect its CircleCI job logs if the connected UI/API becomes available.

## Next steps

1. Confirm remote validation on `c6a9152`; fix any remaining TypeScript/test/build failures.
2. Once validation passes, prepare reviewer templates and keep the private case key separate from reviewer material.
3. Obtain two independent human reviews before interpreting the feature rules.
4. Do not change phrase rules or production recommendation ranking based on the diagnostic sample alone.
5. Keep this branch isolated until reviewed; do not merge without explicit approval.
