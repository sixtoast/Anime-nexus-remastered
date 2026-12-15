# Graded recommendation ranking evaluation

## Purpose

The annotation compiler now preserves the final 0–3 human relevance score and hard-constraint decision for every pooled candidate. This evaluator measures the raw relevance ordering separately from the final list after MMR/diversity optimisation.

It is not a training loop and does not calibrate or change ranking weights.

## Required inputs

1. A complete `compiled-relevance.json` produced by the annotation compiler after two independent reviews and all required adjudications.
2. A private `recommendation-runs.json` containing one full `RecommendationServiceResult` per benchmark query, produced by replaying the same frozen snapshot and query suite through the offline service adapter.

The run file shape is:

```json
{
  "schemaVersion": 1,
  "benchmarkId": "anime-nexus-query-suite-v1",
  "catalogueSnapshotId": "anilist-YYYY-MM-DD-...",
  "recommendations": [
    {
      "queryId": "mood-light-comedy",
      "recommendation": {
        "request": { "task": "mood" },
        "assessments": [
          { "candidateId": "benchmark-id", "preOptimisationRank": 1 }
        ],
        "list": {
          "selected": [
            { "candidateId": "benchmark-id", "position": 0 }
          ]
        }
      }
    }
  ]
}
```

The example shows only the fields used by the evaluator; retain the full service result in the actual private run file. Query IDs, task, benchmark ID and snapshot ID must match the compiled labels exactly.

## Metrics

Two independent tracks are reported:

- **Relevance rank:** candidates ordered by `preOptimisationRank`, before list diversity changes the order.
- **Final list:** candidates ordered by their actual selected list positions.

At each requested K, the evaluator reports:

- Precision@K (relevant hits divided by K);
- Recall@K;
- MRR@K;
- graded nDCG@K using gain (2^{score}-1);
- judgement coverage and constraint-pass coverage;
- unjudged, unknown-constraint and hard-ineligible counts.

Metrics are aggregated as macro averages overall, by recommendation task and by authored query slice. Per-query metrics remain available for inspection.

Only score 2–3 with hard-constraint fit `pass` is relevant. Constraint-fit `fail` and `unknown` never count as relevant or gain. Unjudged candidates receive zero gain for metric computation but are reported separately; this is not a negative human label. Read coverage beside ranking metrics, and do not compare runs with different pools or annotation versions.

If a query has no score-2+ judged candidates, Recall and MRR are null rather than fabricated as zero. Graded nDCG remains defined when a constraint-pass score-1 judgement has non-zero gain; it is null only when ideal DCG is zero. Precision@K still uses K as its denominator, including when the list returns fewer than K items.

## Command

After compiling annotations and saving the private service replay results:

```bash
npm run benchmark:ranking:evaluate -- \
  --compiled-labels data/benchmarks/annotations/<benchmark>/compiled-relevance.json \
  --recommendation-runs data/benchmarks/annotations/<benchmark>/recommendation-runs.json \
  --output anime-nexus-ranking-v1.json \
  --cutoffs 5,10,20
```

The output is written under `data/benchmarks/evaluation-results/` with restrictive local permissions and exclusive creation. Existing reports are never overwritten.

## Release gate

No ranking weight calibration or production activation is justified until the exact frozen benchmark has complete, adjudicated human labels and the evaluator reports the raw relevance rank and final list separately. Synthetic test labels are regression fixtures only.
