# Offline recommendation benchmark runner

## Purpose

Execute the candidate-retrieval stack against a frozen AniList benchmark snapshot, without network requests, paid model inference or production user data. The runner builds benchmark-only ItemProfiles, creates one local index, executes authored query fixtures and prepares blinded reviewer packets. Its programmatic API can additionally replay the unified recommendation service when the caller injects explicit scoring, list-optimisation and explanation policies.

## Inputs

A run file is JSON with:
- schemaVersion = 1;
- benchmarkId and canonical ISO createdAt;
- snapshotPath under data/benchmarks/catalogue-snapshots;
- randomSeed, randomControlCount and optional baselinePopularCount;
- optional CandidateRetrievalPolicy;
- optional programmatic-only `recommendationService` policy bundle. It requires an injected scorer, list policy and explanation policy; there is no default scorer or production ranking weight set. This bundle contains functions and is intentionally not part of the JSON run-file format.
- queries, each containing a RecommendationBenchmarkQuery, a matching RecommendationRequest, optional lexicalTerms, optional paired preferences/aggregates and optional editorialControlIds. Anchors may be supplied as benchmark IDs or as AniList anchorProviderIds; provider IDs are resolved against the frozen snapshot. Do not supply both forms on the same query or request.

The query task must match the retrieval request task. Query anchors must exactly match request anchors and exist in the frozen snapshot. Query as-of date must match the snapshot date. Retrieval request time must be at or after snapshot capture and no later than benchmark creation. Request IDs and query IDs must be unique.

The runner supports three preference modes: no preference context; synthetic preferenceEvidence events (preferred for reproducibility), from which it builds UserPreferenceProfile and AggregatedPreferenceProfile; or a prebuilt profile/aggregate pair. The two evidence/profile modes cannot be mixed. Preference events may use benchmark item IDs or AniList itemProviderIds, which are resolved against the frozen snapshot. Events after request.requestedAt or items absent from the snapshot are rejected. These are benchmark fixtures, never the live user's personal profile.

## Catalogue slice completeness

Each frozen snapshot slice records the actual `pagesRequested` and `pagesFetched` counts, plus the provider's `hasNextPage` value from the final fetched page. The configured `pagesPerSliceLimit` is recorded separately.

- `hasNextPage=false` means AniList reported that the slice was exhausted.
- `hasNextPage=true` is valid only when the configured page limit was reached; that slice is explicitly truncated by the benchmark's collection budget.
- A slice cannot claim more pages requested than were fetched, and duplicate IDs within one slice are rejected as possible pagination overlap.
- Discovery slices intentionally overlap. Because mutable AniList fields can change between requests, the exporter performs a canonical hydration pass after discovery: it collects the unique discovered IDs, re-fetches them in exact-ID batches of at most 50, verifies every batch contains exactly the requested IDs, and replaces every slice copy with that single canonical response for the ID.
- The snapshot builder still rejects conflicting duplicates. Canonical hydration prevents time-separated discovery copies from reaching that guard as competing provider states; it does not weaken or bypass the guard.
- This provides one consistent canonical response per AniList ID, not an atomic provider-wide point-in-time transaction; AniList's public GraphQL API does not expose a catalogue snapshot transaction. The snapshot capture timestamp is recorded after hydration completes.
- Required-ID slices must contain exactly the requested unique IDs, with no extras and no further page.

A truncated snapshot is still a valid bounded benchmark catalogue, but its slice metadata must remain visible in the run manifest and must not be described as a complete provider catalogue.

## Frozen snapshot identity and run provenance

The snapshot ID fingerprints the capture timestamp, as-of date, provider endpoint, a SHA-256 query-set fingerprint covering both the unfiltered catalogue query and the separate exact-ID query, selection policy, configured page budget, per-slice pagination metadata and frozen item contents. Ordinary catalogue requests omit the ID-filter argument entirely; exact required-ID requests use the separate non-null ID-filter query. This means even an empty snapshot has a distinct identity when its capture time or page budget changes.

Snapshots created before the separate unfiltered/required-ID query-set fingerprint was introduced must be regenerated; do not edit their query hash or snapshot ID manually. The prepared run file stores the expected `catalogueSnapshotId`. Execution validates the loaded snapshot and rejects it if its ID differs from the ID bound during preparation. The retrieval manifest also records the snapshot capture time, as-of date, provider endpoint, query hash and full slice-selection metadata. Annotation compilation validates the snapshot and requires the same snapshot ID carried by the reviewer annotations.

Snapshot files and prepared run files created before the complete fingerprint and prepared-run identity check must be regenerated. Do not edit their IDs by hand to bypass validation.

Annotation templates and compiled labels bind to that same snapshot ID. The annotation validator revalidates the supplied snapshot, including its query hash, before accepting the annotation set. It also enforces chronological provenance: the annotation set cannot predate snapshot capture, reviewer ratings cannot predate annotation-set creation, and adjudication cannot predate annotation-set creation or the two initial ratings.

The run manifest repeats the snapshot capture timestamp, as-of date, provider endpoint, full query SHA-256 and selection metadata for auditability. These fields are not independently trusted as a replacement for validating the frozen snapshot and matching its ID.


## Popularity and retrieval separation

The local index is built only from benchmark ItemProfiles. Popularity, favourites, average score and catalogue URLs are not part of those profiles. The top-popularity baseline is selected separately from snapshot popularity, excluding query anchors, and is added as a benchmark control source. It is never blended into channel scores.

Random controls are seeded per query. Editorial controls are optional and must reference the same frozen snapshot.

## Outputs

For each query:
- private retrieval result JSON, including channel scores, admission order and pre/post-quota audit sets;
- through the programmatic API, an optional `RecommendationServiceResult` containing eligibility diagnostics, relevance-only ranks, scores and explanations. Callers must persist this output separately and privately;
- reviewer-pool JSON, containing only blind candidate details;
- annotation-template JSON, ready for two independent reviewers;
- private provenance sidecar, including channel and baseline source attribution.

A run manifest records the snapshot ID, index diagnostics and per-query counts. Output files use exclusive creation and restrictive local permissions. Existing run directories are not overwritten.

Generated retrieval results and annotations are git-ignored. Share only reviewer-pool JSON with reviewers; keep retrieval results, private service output and private sidecars restricted.

## Run command

```bash
npm run benchmark:run:offline -- --input data/benchmarks/queries/offline-run-v1.json
```

First create a frozen snapshot using the existing public AniList exporter:

```bash
npm run benchmark:catalogue:anilist -- --pages-per-slice=10 --include-ids=171018,20464,108465,21202,21355,108632,119661
```

By default it writes `data/benchmarks/catalogue-snapshots/anilist-YYYY-MM-DD.json` and never overwrites an existing capture. For the authored Anime Nexus suite, pass its seven required AniList IDs using `--include-ids`; the exporter fetches and verifies those exact records in an additional deduplicated slice. The exporter uses the public AniList GraphQL endpoint and its built-in request pacing/retry handling. The offline runner itself makes no network calls and never refreshes the catalogue.

## Boundaries

No external calls, model inference, UI changes, production IDs or production profile writes. Benchmark IDs stay in the benchmark namespace. The runner prepares evidence for human review; it does not generate relevance labels or tune ranking weights automatically. The service adapter returns ranked output separately from the blinded reviewer packet. The JSON CLI remains retrieval-only because scorer functions are injected programmatically. Any caller persisting the service result must keep it private. This is a replay/evaluation seam only: its injected scorer must be evaluated against adjudicated labels before any production use.

## Example run-file shape

Replace the snapshot path, benchmark IDs, dates and query details with values from the frozen snapshot. The query metadata anchors and request anchors must be identical.

```json
{
  "schemaVersion": 1,
  "benchmarkId": "anime-nexus-offline-v1",
  "createdAt": "2026-12-13T12:30:00.000Z",
  "snapshotPath": "data/benchmarks/catalogue-snapshots/anilist-2026-12-13.json",
  "randomSeed": "anime-nexus-benchmark-v1",
  "randomControlCount": 10,
  "baselinePopularCount": 20,
  "queries": [
    {
      "query": {
        "queryId": "romance-action-v1",
        "task": "similar_to_title",
        "intentText": "Find a romantic series with a contrasting action-adventure feel.",
        "asOfDate": "2026-12-13",
        "anchorProviderIds": [12345],
        "sliceLabels": ["romance", "action-romance"]
      },
      "request": {
        "task": "similar_to_title",
        "anchorProviderIds": [12345],
        "featureTargets": [
          { "feature": "romance", "direction": "prefer", "importance": "strong" }
        ],
        "limit": 20,
        "requestId": "romance-action-v1",
        "requestedAt": "2026-12-13T12:00:00.000Z"
      },
      "lexicalTerms": ["romance", "action", "adventure"],
      "preferenceEvidence": [
        {
          "itemProviderId": 21202,
          "feature": "humour",
          "event": "explicit-like",
          "direction": "positive",
          "evidenceClass": "explicit-positive",
          "strength": 1,
          "confidence": 0.9,
          "occurredAt": "2026-12-13T12:00:00.000Z",
          "sourceEventId": "synthetic-comedy-like-1"
        }
      ],
      "editorialControlIds": []
    }
  ]
}
```

The placeholder provider ID is illustrative only. Replace it with an actual AniList ID present in the frozen snapshot; the runner resolves it to the benchmarkEntityId before retrieval. Optional preferences and aggregates may be included together on a query fixture when testing the preference-profile channel. The run-file's request time must be at or after snapshot capture and no later than createdAt.


## Consented behavioural outcome evaluation

The offline catalogue benchmark and the local consented-outcome evaluator are intentionally separate. The former uses frozen catalogue snapshots and blinded human relevance judgements; the latter describes actual interactions linked to recommendation impressions from the local consent-aware ledger. Do not import production or personal ledger data into benchmark query fixtures, reviewer packets, annotation files or retrieval sidecars.

Applications with a live feedback-service instance can call `evaluateRecommendationOutcomesFromService({ reader: service })` to evaluate a revision-verified attribution snapshot in-process. If the service cannot verify a stable revision after concurrent writes, the adapter returns no report. For file-based analysis, export the ledger through the recommendation feedback service, place the export in the git-ignored `data/recommendation-outcomes/` directory, then run:

```bash
npm run benchmark:outcomes:evaluate -- --input data/recommendation-outcomes/<export>.json
```

The evaluator reports engagement and explicit feedback separately, with task/engine/position/retrieval-source slices. Its default minimum is 20 exposures per group before rates and reason breakdowns are shown. This threshold is a reporting floor, not statistical power. The report is local-only and observational; it cannot establish population-level effects or causal ranking lift because the current ledger has no cross-user cohort identity. Retrieval-source slices overlap when multiple channels contributed to an impression and must not be summed. Completion is not treated as satisfaction, and no-interaction exposures remain unlabelled.


## API data handling and reviewer artefacts

The full AniList catalogue export is an explicit, manual benchmark operation. The GitHub Actions workflow uses `workflow_dispatch`; it does not run a catalogue export automatically on code pushes. Trigger it only when a benchmark run is genuinely needed, and retain the existing request pacing and retry handling.

The workflow runner uses a frozen snapshot during that one benchmark execution. The shareable artifact contains one focused, blinded diagnostic reviewer pack of 60 candidates for `for-you-fantasy-progression`, with a deterministic shuffled order and a separate diagnostic-only rating template. It deliberately excludes the full 1,021-candidate reviewer pool, full frozen catalogue snapshot, raw AniList `description` fields, prepared run file, private ranking, scores, retrieval provenance and synopsis evidence spans. The 60-candidate pack is a qualitative diagnostic sample, not a representative pool; do not use it to calculate candidate recall or publish benchmark metrics.

The private diagnostic artifact remains separate and contains the query-specific scores, provenance and synopsis evidence spans. It does not contain the full raw synopsis text. Do not copy private diagnostics into blinded reviewer packets.

AniList's current API terms prohibit hoarding or mass collection and using the API as a backup or data-storage service. This benchmark workflow is for bounded internal evaluation, not permission to replicate AniList's catalogue. Do not commit or persist raw catalogue snapshots as a long-term data source. Before using AniList as a continuing production data provider, review the current terms and confirm that the intended recommendation service is permitted; if that cannot be established, use a data provider with an explicit licence that permits the intended storage and recommendation use.
