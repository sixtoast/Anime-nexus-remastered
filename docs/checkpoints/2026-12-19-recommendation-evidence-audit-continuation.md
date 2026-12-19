# Recommendation evidence audit continuation

Date: 2026-12-19
Branch: `audit/synopsis-shadow-precision`
Base: `main`

## Context and priority

Continue the previously agreed recommendation-quality work before changing production recommendation weights or resuming large UI expansion. The current work is limited to validating the synopsis-derived feature evidence layer; recommendation retrieval, scoring, ranking and list optimisation remain unchanged.

## Source corrections

A source inspection found four literal escaped-newline sequences in `lib/synopsis-feature-adjudication.ts`. They were replaced with actual source line breaks.

A subsequent Vercel preview build exposed a TypeScript error in `lib/synopsis-feature-adjudication.test.ts`: the test fixture used `Object.fromEntries`, whose inferred string-indexed type did not satisfy the required mapped feature record when spread into reviewer annotations. The fixture is now explicitly typed as `SynopsisFeatureReviewerFile["annotations"][number]["features"]`.

The fixture correction is committed as `c6a9152c9c97ec83670ba996fe46df40395db26a`.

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
- CircleCI validation for corrected commit `c6a9152`: success.
- Vercel and CircleCI statuses for commit `dbbbb8d30d48fc7b9863c78cd6e9344aa9681a70`: both success. The CircleCI workflow's single validation job runs dependency installation, `npm run typecheck`, `npm run test:visual`, and `npm run build` sequentially; overall success confirms all four steps passed on that commit.
- Vercel logs for `dbbbb8d`: Next.js compilation, TypeScript checking, static-page generation and deployment all completed successfully.

## CI wiring and Gmail audit

The branch contains `.circleci/config.yml` with Node 22 validation steps: dependency installation, typecheck, `test:visual`, and production build.

Gmail notifications and GitHub commit status confirmed:
- CircleCI validation failed for commits `3a115de` and `8e9ffe2`.
- Vercel logs for `8e9ffe2` show Next.js compilation succeeded, then TypeScript checking failed on the two fixture typing errors above.
- The correction was validated by subsequent green CircleCI and Vercel checks; the latest checked branch head `dbbbb8d` is green on both.
- GitHub Actions also reported failures on the separate benchmark-provider branch at commit `686bb33`: Quality checks and Domain and library tests. The emails only report one annotation per failed job; fetching the expired job log artefacts returned 404, so the precise causes cannot currently be confirmed.
- No CircleCI execution/log API is exposed in the connected tools; GitHub commit status is the available authoritative check result.

## Reviewer materials

The blinded packet is stored in the personal Library as `synopsis-shadow-feature-adjudication-packet.json`. It was read back and verified to contain 24 cases (CASE-01 through CASE-24) and all five adjudication features.

Generated two independent blank reviewer templates and an instruction sheet:
- `/mnt/data/synopsis-reviewer-a-template.json`
- `/mnt/data/synopsis-reviewer-b-template.json`
- `/mnt/data/synopsis-review-instructions.md`

Each JSON template contains all 24 case IDs and all five features, initialised to `unclear`; no synopsis, rank, entity ID or private-key mapping is included. The templates are downloadable artefacts, not committed into the repository. The private key remains separate from reviewer material.

## Next steps

1. Obtain two independent human reviews using the separate templates and the blinded packet.
2. Reconstruct or retrieve the private key only for the final local evaluation, after both reviews are locked.
3. Do not change phrase rules or production recommendation ranking based on the diagnostic sample alone.
4. Keep this branch isolated until reviewed; do not merge without explicit approval.
