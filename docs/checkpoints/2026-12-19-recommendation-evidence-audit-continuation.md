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

## Adjudication evaluator and prominence extension

The evaluator validates both reviewer files and the private case key, computes exact judgement agreement and nominal Cohen's kappa, and reports rule-positive validity without inventing consensus.

A further audit found that the reviewer schema collected prominence labels (`central`, `recurring`, `minor`, `unclear`) but the report did not analyse them. This has now been corrected:
- Prominence agreement is calculated only for cases where both reviewers independently judged the feature present.
- The report includes jointly-present case count, exact prominence agreement, nominal Cohen's kappa, and per-reviewer prominence distributions.
- The CLI output now displays judgement agreement and prominence agreement separately.
- Regression tests cover perfect prominence agreement, disagreement about prominence despite agreement about presence, and the zero jointly-present case.
- Prominence is not folded into the presence judgement or rule-validity denominator.

Commits:
- Evaluator and report schema: `a69e7c961aa9626a3fce5a5934ae3adbefc8f17d`
- Prominence regression tests: `e06da715029af56056b3868d2f12b05fc75b6817`
- CLI output: `2eaf73d41e652b546a51f121c9806567cded39bc`

## Existing adjudication design retained

- 24 blinded cases: all 12 rule-positive cases plus 12 rank-stratified controls.
- Two independent reviewers; every yes judgement requires an evidence span.
- Per-feature exact judgement agreement and nominal Cohen's kappa.
- Prominence agreement is a separate analysis over jointly-present cases only.
- Rule-positive validity requires both reviewers to mark yes; disagreement and unclear labels remain visible.
- Control both-yes cases are leads for further rule-coverage investigation, not a recall estimate.
- No production ranking, retrieval or scoring changes.

## Verification status

- Earlier corrected implementation commit `dbbbb8d30d48fc7b9863c78cd6e9344aa9681a70`: Vercel and CircleCI both passed. CircleCI's sequential validation job covered dependency installation, typecheck, `test:visual`, and production build.
- The documentation-only checkpoint commit `8e617716bbf7b3e2c07d3bb3ebd5fcb1ea76b2e2`: Vercel and CircleCI both passed.
- New prominence evaluator, test and CLI commits: awaiting fresh remote CI validation. Do not claim these new changes pass until their checks complete.
- The live Codespaces terminal is not accessible through the connected tools; no local test command is claimed.

## CI wiring and Gmail audit

The branch contains `.circleci/config.yml` with Node 22 validation steps: dependency installation, typecheck, `test:visual`, and production build.

Gmail notifications and GitHub commit status confirmed:
- CircleCI validation failed for commits `3a115de` and `8e9ffe2`.
- Vercel logs for `8e9ffe2` show Next.js compilation succeeded, then TypeScript checking failed on the two fixture typing errors above.
- The correction was validated by subsequent green CircleCI and Vercel checks; the latest checked pre-prominence implementation commit `dbbbb8d` was green on both.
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

1. Confirm CI for the prominence extension.
2. Obtain two independent human reviews using the separate templates and the blinded packet.
3. Reconstruct or retrieve the private key only for the final local evaluation, after both reviews are locked.
4. Do not change phrase rules or production recommendation ranking based on the diagnostic sample alone.
5. Keep this branch isolated until reviewed; do not merge without explicit approval.
