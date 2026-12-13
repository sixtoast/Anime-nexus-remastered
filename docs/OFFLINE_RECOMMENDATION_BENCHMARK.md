# Offline recommendation benchmark runner

## Purpose

Execute the candidate-retrieval stack against a frozen AniList benchmark snapshot, without network requests, paid model inference or production user data. The runner builds benchmark-only ItemProfiles, creates one local index, executes authored query fixtures and prepares blinded reviewer packets.

## Inputs

A run file is JSON with:
- schemaVersion = 1;
- benchmarkId and canonical ISO createdAt;
- snapshotPath under data/benchmarks/catalogue-snapshots;
- randomSeed, randomControlCount and optional baselinePopularCount;
- optional CandidateRetrievalPolicy;
- queries, each containing a RecommendationBenchmarkQuery, a matching RecommendationRequest, optional lexicalTerms, optional paired preferences/aggregates and optional editorialControlIds.

The query task must match the retrieval request task. Query anchors must exactly match request anchors and exist in the frozen snapshot. Query as-of date must match the snapshot date. Retrieval request time must be at or after snapshot capture and no later than benchmark creation. Request IDs and query IDs must be unique.

The runner supports optional UserPreferenceProfile and AggregatedPreferenceProfile inputs, but they must be supplied together. These are fixture data, not the live user's personal profile.

## Popularity and retrieval separation

The local index is built only from benchmark ItemProfiles. Popularity, favourites, average score and catalogue URLs are not part of those profiles. The top-popularity baseline is selected separately from snapshot popularity, excluding query anchors, and is added as a benchmark control source. It is never blended into channel scores.

Random controls are seeded per query. Editorial controls are optional and must reference the same frozen snapshot.

## Outputs

For each query:
- private retrieval result JSON, including channel scores, admission order and pre/post-quota audit sets;
- reviewer-pool JSON, containing only blind candidate details;
- annotation-template JSON, ready for two independent reviewers;
- private provenance sidecar, including channel and baseline source attribution.

A run manifest records the snapshot ID, index diagnostics and per-query counts. Output files use exclusive creation and restrictive local permissions. Existing run directories are not overwritten.

Generated retrieval results and annotations are git-ignored. Share only reviewer-pool JSON with reviewers; keep retrieval results and private sidecars restricted.

## Run command

```bash
npm run benchmark:run:offline -- --input data/benchmarks/queries/offline-run-v1.json
```

The snapshot must already exist in the approved snapshot directory. The runner does not export or refresh the catalogue.

## Boundaries

No external calls, model inference, UI changes, production IDs or production profile writes. Benchmark IDs stay in the benchmark namespace. The runner prepares evidence for human review; it does not generate relevance labels or tune ranking weights automatically.
