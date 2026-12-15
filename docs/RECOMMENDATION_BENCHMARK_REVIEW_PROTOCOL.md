# Benchmark reviewer agreement and annotation rubric

## Purpose

The benchmark uses two independent reviewers per candidate. Agreement is measured before adjudication so disagreement is not hidden by the final relevance labels. These metrics assess annotation consistency; they do not measure recommendation quality.

## Rating rubric

### Relevance score

| Score | Meaning | Guidance |
|---|---|---|
| 0 | Not relevant | Does not meaningfully satisfy the query's central intent. |
| 1 | Weak | Shares a surface feature, genre or keyword, but misses an important part of the requested experience. |
| 2 | Relevant | A reasonable recommendation that satisfies the central intent, even if it is not an especially strong match. |
| 3 | Strong | An especially good match across the most important dimensions of the query. |

Review the complete query intent, not one isolated keyword. Do not reward popularity, familiarity or personal preference unless the query explicitly asks for it. Use the reason codes to record the strongest evidence for the rating.

### Hard-constraint fit

- `pass`: the candidate satisfies all explicit hard constraints that can be verified from the frozen catalogue.
- `fail`: the candidate violates at least one explicit hard constraint.
- `unknown`: available catalogue evidence is insufficient to decide.

Do not convert missing metadata into a pass or fail. Use `unknown` and record the missing evidence in the rationale. A failed hard constraint makes a candidate ineligible even if its relevance score is high.

The reviewer packet exposes the frozen AniList `status` as non-ranking context. Judge it against the query's `asOfDate`: `NOT_YET_RELEASED` is a hard-constraint `fail` for `tonight` and the current `franchise_next` queries, which require a title that can be watched next. If status is absent, use `unknown`; do not infer availability from an absent release year. For other task types, status alone is not a failure unless the query explicitly requires current availability.

### Reasons

Choose one or more reason codes that explain the rating: premise, genre, tone, character dynamics, world-building, pacing, action, romance, comedy, franchise continuity, format, runtime, novelty, popularity or other. Popularity-fit should only be used when popularity is part of the query's intent.

## Independent review and adjudication

1. Each reviewer rates every candidate independently, without seeing the other reviewer's ratings or retrieval-channel provenance.
2. Use opaque reviewer IDs. Do not include names or personal data in the annotation file.
3. If either the relevance score or hard-constraint fit differs, an independent adjudicator makes one final decision and records a concise decision note.
4. Do not adjudicate when the initial reviewers agree on both fields.
5. Compile relevance labels only after every pooled candidate has two initial ratings and every disagreement has been adjudicated.

The compiler treats score 2 or 3 with constraint-fit `pass` as relevant. Scores 0 or 1 with `pass` are non-relevant. Constraint-fit `fail` is ineligible, and `unknown` remains unresolved rather than being silently counted as relevant or irrelevant.

## Agreement metrics

Run the agreement evaluator before compiling labels:

```bash
npm run benchmark:annotations:agreement -- --snapshot data/benchmarks/catalogue-snapshots/anilist-YYYY-MM-DD.json --annotations data/benchmarks/annotations/anime-nexus-query-suite-v1/<file>.json
```

It reports:
- review coverage: fully reviewed, partially reviewed and unreviewed candidates;
- exact agreement rate for relevance score and hard-constraint fit;
- quadratic-weighted Cohen's kappa for the ordinal 0–3 score;
- unweighted Cohen's kappa for the nominal pass/fail/unknown constraint field.

Kappa is undefined when chance-expected agreement is 1 or no candidate has two ratings; the report returns null rather than inventing a value. Interpret kappa alongside exact agreement and category prevalence, especially with small samples or highly imbalanced labels.

After the review is complete, compile adjudicated labels and run candidate-recall evaluation as documented in `RECOMMENDATION_BENCHMARK_QUERY_SUITE.md`. Keep reviewer files, agreement reports, compiled labels and private retrieval data local and out of version control.
