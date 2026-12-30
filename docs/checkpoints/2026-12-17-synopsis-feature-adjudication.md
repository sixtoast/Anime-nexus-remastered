# Synopsis feature adjudication sample

Date: 2026-12-17
Branch: `audit/synopsis-shadow-precision`
Frozen benchmark: `anime-nexus-query-suite-v1`
Snapshot: `anilist-2026-12-16-cdff9b46598aeaec`
Query: `for-you-fantasy-progression`

## Purpose

Create a small, blinded human-review packet to assess the semantic validity of the existing synopsis-shadow feature observations. This is feature-evidence adjudication, not recommendation relevance grading and not a candidate-recall benchmark.

## Sampling

- Include all 12 rule-positive candidates from the 271 eligible/scored candidates.
- Add 12 rule-negative controls, one deterministic random sample from each of 12 equal-width raw relevance-rank bands.
- Control seed: `anime-nexus-synopsis-shadow-review-v1`.
- Shuffle all 24 cases and replace entity IDs with CASE labels in the reviewer packet.
- No rank, score, retrieval channel, matched-feature flag or phrase evidence is exposed in the reviewer packet.
- A separate private key retains the case-to-entity mapping, raw rank and rule match labels.

This is an enriched diagnostic sample. It is not a representative prevalence sample. The 12 positive cases exhaust the current rule-positive set for this pool, but the 12 controls cannot support a population recall estimate. Do not calculate recall, prevalence or ranking metrics from these annotations.

## Annotation rubric

Review each description independently for:
- party dynamics: recurring meaningful ensemble interaction/cooperation;
- adventure structure: materially quest-, exploration-, expedition- or objective-led story;
- skill progression: meaningful development of abilities through practice/training/mastery;
- character growth: meaningful change in values, behaviour, relationships, maturity or self-understanding;
- humour prominence: deliberate recurring comedy as part of tone or structure.

For each feature record yes/no/unclear, prominence (central/recurring/minor/unclear), a short supporting evidence span for yes, and optional notes. A phrase match alone is not sufficient. Generic aspirations, one-off group mentions, isolated jokes and promotional wording should not automatically count. Career training is only skill progression when ability development is materially central. Finding a purpose alone is not character growth.

Descriptions may contain plot details/spoilers; the packet warns reviewers. Missing or unusable descriptions should be marked unclear.

## Artefacts created

- Reviewer packet: `/mnt/data/synopsis-shadow-feature-adjudication-packet.json`
  - SHA-256: `c4436cc55a7b2eb4964ab2512b727715fe917cf517a2728ff12b2e446125bb99`
- Private key: `/mnt/data/synopsis-shadow-feature-adjudication-private-key.json`
  - SHA-256: `2e3ca45b17bd82d12d24691602e5c1197f1f5f767357f1317dc2d68cbffd59e4`

The packet contains 24 cases and no missing descriptions. The private key must not be shared with reviewers until annotations are locked.

## Interpretation limits and next steps

1. Obtain independent judgements; do not self-label the cases using the rule output.
2. Compare reviewer judgements with the private key only after annotations are final.
3. Report rule-positive semantic validity feature by feature, with uncertainty and disagreement visible.
4. Treat negative-control discoveries as candidates for future rule coverage investigation, not immediate rule changes.
5. Do not change phrase rules, scoring weights, production retrieval or ranking based on this small sample alone.
6. Keep this packet and key private; do not place synopsis descriptions in public manifests or ordinary reviewer pools.
