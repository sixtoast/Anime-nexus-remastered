# Recommendation evidence audit continuation

Date: 2026-12-19
Branch: `audit/synopsis-shadow-precision`
Base: `main`

## Context and priority

Continue the previously agreed recommendation-quality work before changing production recommendation weights or resuming large UI expansion. The current work is limited to validating the synopsis-derived feature evidence layer; recommendation retrieval, scoring, ranking and list optimisation remain unchanged.

## Issue found and fixed

A source inspection found four literal escaped-newline sequences in `lib/synopsis-feature-adjudication.ts`. They had been committed as the two characters `\\n` inside TypeScript declarations/statements, which would make the file invalid TypeScript.

Replaced the four malformed sequences with actual source line breaks. GitHub read-back confirms:
- the four malformed sequences are absent;
- reviewer judgement count declarations are separate valid source lines;
- the two reviewer count increments are separate valid source lines.

This is a source-level correction only. It has not yet been confirmed by a TypeScript compiler or test runner.

## Existing adjudication design retained

- 24 blinded cases: all 12 rule-positive cases plus 12 rank-stratified controls.
- Two independent reviewers; every yes judgement requires an evidence span.
- Per-feature exact agreement and nominal Cohen's kappa.
- Rule-positive validity requires both reviewers to mark yes; disagreement and unclear labels remain visible.
- Control both-yes cases are leads for further rule-coverage investigation, not a recall estimate.
- No production ranking, retrieval or scoring changes.

## Verification status

- GitHub source read-back: passed.
- Malformed literal newline scan: zero occurrences.
- Typecheck: pending.
- Focused adjudication tests: pending.
- Full library tests: pending.
- Build: pending.

CircleCI is now connected to the repository. Check the status of the commit containing this correction for an actual remote validation result; do not claim tests passed until CircleCI reports success.

## Next steps

1. Confirm CircleCI ran on this branch and inspect typecheck, test and build results.
2. If validation passes, prepare reviewer templates and keep the private case key separate from reviewer material.
3. Obtain two independent human reviews before interpreting the feature rules.
4. Do not change phrase rules or production recommendation ranking based on the diagnostic sample alone.
5. Keep this branch isolated until reviewed; do not merge without explicit approval.

## Additional annotation-consistency guard

A further review identified an internally contradictory annotation state: a reviewer could mark a feature as `no` or `unclear` while assigning it prominence such as `central`. The evaluator now rejects that combination and requires prominence to remain `unclear` unless the feature is judged present. A focused regression test covers this case.

This is an annotation-validation improvement only; it does not alter any recommendation output or scoring.

## CI wiring

The branch did not yet contain `.circleci/config.yml`, so the connected CircleCI project could not validate this branch's commits using the new pipeline. Added the same Node 22 validation workflow to this branch. It runs dependency installation, typecheck, the full `test:visual` suite and production build. A CircleCI result is still pending confirmation.
