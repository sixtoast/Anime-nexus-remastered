# Recommendation benchmark annotation protocol — v1.0.0

## Purpose

This protocol defines how to create human-labelled relevance judgements for candidate retrieval. It is separate from production user profiles, recommendation feedback and model-training data.

A catalogue snapshot is not a relevance benchmark. Candidate recall only becomes meaningful when query intent, candidate pools and relevance decisions are documented and independently reviewed.

## Query coverage

The initial benchmark should include all recommendation tasks:
- `for_you`: broad, multi-interest taste;
- `tonight`: context/time-constrained selection;
- `similar_to_title`: similarity to one or more anchor titles;
- `because_you_liked`: similarity grounded in a liked anchor;
- `hidden_gems`: relevance with a deliberate popularity/novelty constraint;
- `franchise_next`: canonical franchise or relation continuity;
- `mood`: a clearly described emotional or tonal request.

Queries should be independent, realistic intents, not paraphrases. Separate hard constraints from soft preferences. Do not infer a constraint from vague wording. Each query is tied to the exact catalogue snapshot and as-of date.

## Candidate pooling

Pool the union of candidates from every active retrieval channel. Also include a simple baseline, a reproducibly sampled catalogue control set and editorial controls for known edge cases where useful. Deduplicate by benchmark entity ID.

Keep the pooling-source map separately. Reviewers must not see retrieval channel, rank, popularity, score or which system proposed an item. A pooled benchmark measures recall against its judged pool, not every possible relevant title; random/editorial controls reduce but do not eliminate pooling bias.

### Focused diagnostic review packs

A focused diagnostic pack may contain a blinded, shuffled sample drawn from the raw top and bottom 30 of one experimental ranking. It exists to inspect ranking extremes without asking reviewers to label the full broad pool. It is not a representative candidate pool, does not satisfy the full-pool compilation gate and must not be used to calculate candidate recall, precision, NDCG or other benchmark metrics. Its template is deliberately separate from the official annotation compiler format. Keep the private mapping from candidate IDs to raw rank in the restricted diagnostic report only.

## Human rating rubric

Each candidate receives two independent ratings before it enters a completed benchmark.

| Score | Meaning | Guidance |
|---:|---|---|
| 0 | Irrelevant | Does not meaningfully satisfy the request. |
| 1 | Weak / adjacent | Shares a superficial element but misses the main intent. |
| 2 | Relevant | A good match for the stated intent. |
| 3 | Excellent | An especially strong match for the stated intent. |

Rate hard-constraint fit separately:
- `pass`: all assessable hard constraints are met;
- `fail`: at least one hard constraint is demonstrably violated;
- `unknown`: catalogue evidence is insufficient to determine fit.

The blinded reviewer packet includes the AniList release `status` captured in the frozen snapshot. Interpret it relative to the query's `asOfDate`. For `tonight` queries, `NOT_YET_RELEASED` means the title is not available to watch that night and hard-constraint fit must be `fail`. The current `franchise_next` fixtures also ask for the next entry to continue watching, so `NOT_YET_RELEASED` is `fail` there. If status is missing, use `unknown`; do not infer availability from a missing release year. For other tasks, status is contextual evidence and is not automatically a failure unless the query requires current availability.

For candidate recall, a candidate is relevant only when its final score is at least 2 **and** hard-constraint fit is `pass`. Unknown constraint fit is excluded from the positive set and reported separately; it is never silently treated as pass or fail.

Each rating includes one or more reason codes. Optional rationale is concise, evidence-based and spoiler-safe. Use opaque reviewer codes, never real names, account IDs or personal data.

## Disagreement and adjudication

- Exactly two independent initial reviewers rate every pooled candidate; additional initial ratings are rejected.
- If either score or hard-constraint decision differs, a third reviewer adjudicates after both initial ratings have been submitted. Adjudication is rejected when the two initial reviewers agree.
- Adjudication includes a concise decision note and supporting reason codes.
- Do not average ordinal ratings.
- If there is no disagreement, the common score and constraint decision are final.

## Compilation and release gate

The annotation file contains only query, candidate IDs and blinded human ratings. Pooling-source provenance is held in a separate restricted sidecar. The compiler refuses incomplete pools, missing second reviews and unresolved disagreements. It emits positive benchmark-local IDs per query, reviewed counts, unresolved-constraint counts, ineligible counts and non-relevant counts.

A benchmark release should also publish judgement coverage and query-slice counts. Do not compare retrieval systems unless every system uses the same frozen pool and final labels.

## Leakage and privacy

- Freeze the catalogue before annotation.
- Query as-of date must equal snapshot date.
- Do not use future metadata, interactions or outcomes to label a historical query.
- Do not import real user histories without explicit consent and de-identification.
- Annotation files and reviewer notes stay local and are not committed by default.
- Benchmark-local entity IDs must never be written into production identity or user-profile stores.

## Limitations

The first AniList snapshot exporter samples popularity, score and ID-sorted slices. This is not a representative sample of all anime. It does not validate long-tail performance, and pooled relevance is not exhaustive ground truth. Add documented format/year/season/genre and low-popularity strata before making broad catalogue claims.


## Local compilation command

After two independent reviewers have rated every candidate and any disagreements have been adjudicated, compile the completed annotation file against the exact frozen snapshot:

```bash
npm run benchmark:annotations:compile -- \
  --snapshot data/benchmarks/catalogue-snapshots/<snapshot>.json \
  --annotations data/benchmarks/annotations/<benchmark>/<query>/completed-annotations.json \
  --compiled-at 2026-12-13T14:00:00.000Z
```

The command rejects private provenance sidecars, validates the complete review gate and chronology, and writes a non-overwriting `compiled-relevance.json` in the benchmark's local annotation directory. It makes no network requests.
