# Blinded recommendation benchmark candidate pooling — 2026-12-13

## Purpose

This utility builds the reviewer-facing candidate set and a separate source-provenance sidecar. Reviewers must not see which retrieval channel produced a candidate, its retrieval order, or its internal score.

## Pool construction

For each benchmark query, supply candidate IDs from every retrieval channel being compared, plus optional baseline-popular and editorial-control candidates. The builder:
- validates all IDs against the same frozen catalogue;
- rejects duplicate IDs within an individual source list;
- unions candidates across sources;
- records every source contribution in a separate sidecar;
- adds a reproducible random sample from catalogue items not already pooled;
- deterministically shuffles the reviewer-facing candidate order using a seed;
- refuses to silently truncate candidates or oversample controls.

The random sample is a control, not a claim that the sample is representative. The pool remains a judged subset; it is not exhaustive ground truth for all anime.

## Files and privacy

The returned `pool` contains only query ID, candidate IDs and `blindReview: true`. Keep the separate provenance/diagnostics sidecar (including the random seed) with restricted benchmark records; never send it to reviewers. The `provenance` sidecar must be stored separately with restricted access and must never be sent to reviewers. The repository ignores local annotation JSON under `data/benchmarks/annotations/`; do not commit reviewer notes or personal data.

## Determinism

The same catalogue, per-source candidate sets, random-control count and seed produce the same pool, ordering and provenance. Change the seed only when intentionally creating a distinct sampling run.

## Validation

The test suite covers deduplication, multi-channel source attribution, deterministic sampling/order, invalid IDs, empty pools and control oversampling. The builder is offline and does not call external APIs.


## Local packet preparation

Run `npm run benchmark:pool:prepare -- --input <local-input.json>`. The input references a frozen snapshot under `data/benchmarks/catalogue-snapshots/`, a single query and candidate IDs grouped by source.

The command writes:
- `reviewer-pool.json`: shuffled titles and non-ranking catalogue details;
- `annotation-template.json`: the validated empty rating structure;
- `private/provenance-sidecar.json`: source mapping, random seed and diagnostics.

The private sidecar is stored in its own subdirectory and must never be shared with reviewers. Generated nested annotation JSON is ignored by Git.


### Input example

```json
{
  "schemaVersion": 1,
  "benchmarkId": "anime-nexus-v1",
  "createdAt": "2026-12-13T13:00:00.000Z",
  "catalogueSnapshotPath": "data/benchmarks/catalogue-snapshots/anilist-snapshot.json",
  "query": {
    "queryId": "mood-comedy-01",
    "task": "mood",
    "intentText": "Find a funny fantasy anime with strong character chemistry.",
    "asOfDate": "2026-12-13",
    "anchorEntityIds": [],
    "sliceLabels": ["mood", "comedy"]
  },
  "candidatesBySource": {
    "lexical": ["anime:bench-anilist-..."],
    "preference-profile": [],
    "baseline-popular": []
  },
  "randomControlCount": 8,
  "randomSeed": "anime-nexus-v1-mood-comedy-01"
}
```

All candidate and anchor IDs must exist in the referenced snapshot. The example IDs are illustrative placeholders, not valid IDs to copy.


## Direct retrieval integration

Use `createRecommendationBenchmarkReviewPacketFromRetrieval` to pool the full observed pre-quota candidate IDs from each active retrieval channel. The packet adapter also accepts baseline-popular and editorial-control IDs. It keeps pre/post-quota counts, bounded-scan warnings and global-drop diagnostics in the private sidecar; the reviewer packet remains source-blind. Candidate IDs are still validated against the exact frozen snapshot.


Reviewer packets intentionally omit catalogue source URLs as well as popularity fields. A direct link to a catalogue page could expose popularity or ratings and compromise blinding; reviewers receive only non-ranking metadata needed to identify and assess each title. The packet includes the frozen AniList release `status` alongside format, release year, episode count, duration and genres so reviewers can assess as-of availability without opening a ranking-bearing catalogue page.

Query anchors are never candidate-pool entries and are excluded from random controls. Reviewer packets also omit catalogue source URLs because opening a catalogue page could reveal popularity or rating signals. Anchor exclusions remain visible only in the private retrieval audit.
