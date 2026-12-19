# Recommendation evidence audit continuation

Date: 2026-12-19
Branch: `audit/synopsis-shadow-precision`
Base: `main`

## Context and priority

Continue the previously agreed recommendation-quality work before changing production recommendation weights or resuming large UI expansion. The current work is limited to validating the synopsis-derived feature evidence layer; recommendation retrieval, scoring, ranking and list optimisation remain unchanged.

## Source corrections

A source inspection found four literal escaped-newline sequences in `lib/synopsis-feature-adjudication.ts`. They were replaced with actual source line breaks.

A subsequent Vercel preview build exposed a TypeScript error in `lib/synopsis-feature-adjudication.test.ts`: the test fixture used `Object.fromEntries`, whose inferred string-indexed type did not satisfy the required mapped feature record when spread into reviewer annotations. The fixture is now explicitly typed as `SynopsisFeatureReviewerFile["annotations"][number]["features"]`.

The fixture correction is committed as `c6a9152c9c97ec83670ba996fe46df40395db26a`. The successful Vercel build for checkpoint commit `b103dcc7072259f1823861a63445502c5e0c36b4` confirms the correction.

## Existing adjudication design retained

- 24 blinded cases: all 12 rule-positive cases plus 12 rank-stratified controls.
- Two independent reviewers; every yes judgement requires an evidence span.
- Per-feature exact agreement and nominal Cohen's kappa.
- Rule-positive validity requires both reviewers to mark yes; disagreement and unclear labels remain visible.
- Control both-yes cases are leads for further rule-coverage investigation, not a recall estimate.
- No production ranking, retrieval or scoring changes.

## Verification status

- GitHub source read-back: passed.
- Earlier Vercel preview build on `8e9ffe2`: failed during TypeScript checking with two fixture typing errors in `lib/synopsis-feature-adjudication.test.ts`.
- Corrected fixture: Vercel preview build on `b103dcc` is READY; logs confirm TypeScript checking, static-page generation and production build completion.
- Vercel status for the latest checkpoint commit `63d479e`: success.
- CircleCI status for `63d479e`: pending at last check.
- Focused tests and the full `test:visual` suite: not yet confirmed passing.

## CI wiring and Gmail audit

The branch contains `.circleci/config.yml` with Node 22 validation steps: dependency installation, typecheck, `test:visual`, and production build.

Gmail notifications and GitHub commit status confirmed:
- CircleCI validation failed for commits `3a115de` and `8e9ffe2`.
- Vercel logs for `8e9ffe2` show Next.js compilation succeeded, then TypeScript checking failed on the two fixture typing errors above. This is the confirmed Vercel failure cause; CircleCI's own job logs were not available through the connected integrations, so the same cause for CircleCI is probable but not independently confirmed.
- GitHub Actions also reported failures on the separate benchmark-provider branch at commit `686bb33`: Quality checks and Domain and library tests. The emails only report one annotation per failed job; fetching the expired job log artefacts returned 404, so the precise causes cannot currently be confirmed.
- The latest CircleCI job link is available from GitHub commit status, but no CircleCI execution/log API is exposed in the connected tools.

## Reviewer materials

The blinded packet is stored in the personal Library as `synopsis-shadow-feature-adjudication-packet.json`. It was read back and verified to contain 24 cases (CASE-01 through CASE-24) and all five adjudication features.

Generated and independently validated two blank reviewer templates:
- `/mnt/data/synopsis-reviewer-a-template.json`
- `/mnt/data/synopsis-reviewer-b-template.json`
- `/mnt/data/synopsis-review-instructions.md`

Each JSON template contains all 24 case IDs and all five features, initialised to `unclear`; no synopsis, rank, entity ID or private-key mapping is included. The templates are downloadable artefacts, not committed into the repository. The private key remains separate from reviewer material.

## Next steps

1. Confirm CircleCI validation on the latest checkpoint commit and inspect its result.
2. Obtain two independent human reviews using the separate templates and the blinded packet.
3. Reconstruct or retrieve the private key only for the final local evaluation, after both reviews are locked.
4. Do not change phrase rules or production recommendation ranking based on the diagnostic sample alone.
5. Keep this branch isolated until reviewed; do not merge without explicit approval.
