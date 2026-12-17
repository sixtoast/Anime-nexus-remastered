# Synopsis feature adjudication evaluator

Date: 2026-12-17
Branch: `audit/synopsis-shadow-precision`

## Purpose

Add a reproducible, private evaluator for the 24-case synopsis feature adjudication packet. The evaluator is deliberately separate from the existing recommendation-relevance annotation compiler and agreement evaluator: this task judges five feature-presence claims, not whether a recommendation matches a user's intent.

## Implementation

- `lib/synopsis-feature-adjudication.ts` validates the two reviewer files and the private case key, then computes per-feature exact agreement and nominal Cohen's kappa.
- Reviewer judgement counts are reported separately for each reviewer.
- For rule-positive cases, the report distinguishes both-reviewers-yes, both-reviewers-no, disagreement/unclear, and each reviewer's yes count. The strict observed-validity fraction is both-reviewers-yes divided by all rule-positive cases; it does not silently turn disagreements into consensus.
- For rule-negative controls, it reports cases where both reviewers independently marked yes. These are leads for future rule-coverage investigation, not a recall estimate.
- `scripts/evaluate-synopsis-feature-adjudication.ts` reads local packet/key/reviewer files and writes a mode-0600 private report without overwriting an existing report.
- `lib/synopsis-feature-adjudication.test.ts` covers agreement, disagreement visibility, incomplete reviews, reviewer independence, evidence requirements and key completeness.
- Added `npm run benchmark:synopsis:adjudication`.

## Local key reconstruction

The original private key was not present in the active runtime. It was reconstructed from the blinded packet plus the full private diagnostic report by matching each packet title to the report's ranked candidate record and shadow evidence. All 24 titles resolved uniquely; the reconstructed key contains 24 unique candidate IDs and 12 rule-positive cases / 12 feature observations.

Local artefact:
- `/mnt/data/synopsis-shadow-feature-adjudication-private-key.json`
- SHA-256: `493077baa3b637c9b58db687701fc539f96cf0389960ab0b612879600702d6fe`

The key is a local private artefact and is not committed. Do not share it with reviewers before their annotation files are locked.

## Run command

After two independent reviewer JSON files are complete and stored under `data/benchmarks/annotations/` (outside any `private` directory), run:

```sh
npm run benchmark:synopsis:adjudication -- \
  --packet data/benchmarks/diagnostic-results/synopsis-shadow-feature-adjudication-packet.json \
  --private-key data/benchmarks/diagnostic-results/synopsis-shadow-feature-adjudication-private-key.json \
  --reviewer-one data/benchmarks/annotations/reviewer-one.json \
  --reviewer-two data/benchmarks/annotations/reviewer-two.json
```

The CLI writes to `data/benchmarks/diagnostic-results/<packetId>/synopsis-feature-adjudication-report.json` using exclusive creation and restrictive permissions. Keep packet, key, reviewer annotations and report in ignored local benchmark storage; none belongs in public benchmark manifests.

## Interpretation limits

- Both initial reviewers must annotate all 24 cases and provide evidence for every yes judgement.
- No adjudication or consensus is invented. Disagreement and unclear labels remain visible.
- The 12 rule-positive cases are exhaustive for this query's current positive set, but the 12 controls are only a deterministic rank-stratified diagnostic sample.
- Do not estimate prevalence, recall, candidate relevance, or ranking quality from this sample.
- Do not broaden phrase rules or change production retrieval/scoring/ranking from these results alone.

## Verification status

GitHub read-back and branch comparison are required after the commits. The test file is added, but this assistant session cannot run the live Codespaces Node 22 test/typecheck commands. Do not report the tests as passed until they are executed in that environment.
