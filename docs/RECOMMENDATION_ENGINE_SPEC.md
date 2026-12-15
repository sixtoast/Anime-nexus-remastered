# Recommendation Engine — Remastered Architecture Specification

**Status:** Architecture baseline; implementation in progress  
**Scope:** Backend/domain architecture only. UI presentation is out of scope.  
**Primary constraint:** The core system must run deterministically without paid AI APIs, remote model inference or per-request token costs.

## 1. Product objective

Build a recommendation system that predicts *personal fit*, not merely shared genres or popularity. It should understand several simultaneous interests, adapt to explicit viewing intent, discover relevant titles outside a user's usual patterns, and learn from meaningful outcomes without treating silence as dislike.

The system must be useful with an empty or small library. It must also remain explainable, testable, privacy-conscious and independent of any single catalogue provider.

A larger model, more features or an AI label does not make a recommender better. Improvements must be demonstrated against reproducible baselines.

## 2. Non-negotiable principles

1. **One recommendation domain service.** Every product surface calls the same versioned service contract. A surface may supply a different task or intent, but it must not have its own hidden ranker.
2. **Candidate recall before ranking.** A ranker cannot recover relevant anime that retrieval never found. Measure retrieval separately.
3. **Evidence before inference.** Provider facts, inferred features and user preferences remain distinct and carry provenance/confidence.
4. **Missing is not neutral.** Unknown metadata must not silently become a positive match, a negative match or a fabricated default.
5. **Multiple interests, not one personality label.** Users can enjoy romance, action and psychological stories for different reasons at the same time.
6. **Intent can override taste, not erase it.** Explicit requests such as “short, funny fantasy tonight” should strongly guide the current request while preserving longer-term preferences.
7. **Behaviour is contextual.** An impression is not a rejection; opening is not satisfaction; completion is not automatically enjoyment.
8. **No false precision.** Relevance, evidence coverage, uncertainty and predicted outcomes are separate values.
9. **Deterministic core.** Same catalogue snapshot, profile, request and engine version produce the same result.
10. **Progressive sophistication.** Start content-first; add collaborative or learned models only when the amount and quality of consented data justify them.

## 3. Proposed pipeline

`Request → Profile Snapshot → Candidate Retrieval → Eligibility → Feature Hydration → Ranking → List Optimisation → Explanation → Impression Ledger`

Each stage has a stable typed contract and can be tested independently.

### 3.1 Request contract

A request identifies its task:

- `for_you`: long-term personalised discovery.
- `tonight`: current session intent and practical constraints.
- `similar_to_title`: item-to-item similarity with selectable dimensions.
- `because_you_liked`: explainable recommendations anchored to one or more titles.
- `hidden_gems`: quality-aware long-tail discovery, not simply low popularity.
- `franchise_next`: graph-aware continuation or watch-order discovery.
- `mood`: user-selected emotional/narrative target.

It may also carry hard constraints (format, episode/runtime ceiling, release era, language/dub preference, excluded content, region availability where verified) and soft preferences (tone, pacing, novelty). Hard constraints are applied as eligibility rules, never disguised as small score penalties.

### 3.2 Canonical item representation

Every anime receives a versioned `ItemProfile` built from the canonical identity and catalogue graph.

Separate four layers:

**A. Observed facts**
- Genres, provider tags, format, episode count, duration, season/year, status, synopsis, studios, staff, characters, relations and source ratings.
- Each fact retains source, source identifier, retrieval time, freshness and any provider confidence.
- Conflicting values remain visible as competing observations until a field-specific resolver chooses a display value.

**B. Interpreted features**
- Narrative: mystery density, world-building, character focus, political complexity, stakes, episodic/serial structure.
- Emotional: humour, warmth, melancholy, hope, tension, wonder, romance, darkness.
- Experience: action intensity, pacing, cognitive load, spectacle, dialogue density, atmosphere.
- Relationship: chemistry, ensemble focus, rivalry, found-family emphasis and relationship progression.
- Commitment: episode count, typical duration, franchise size and watch-order complexity.
- Production/style: visual style, soundtrack emphasis and adaptation type where evidence exists.

This is a controlled taxonomy, not an unbounded bag of guessed labels. Features can be numeric, categorical or unknown.

**C. Evidence**
Each interpreted feature stores:
- value and scale definition;
- evidence type (provider tag, synopsis phrase, structured credit, human annotation, derived rule);
- source/provenance and timestamp;
- confidence and coverage;
- rule/model version;
- optional short evidence span for audit and explanation.

Observed tags must not be promoted into verified semantic truths. Broad synopsis keyword rules are weak evidence. Correlated features must not be counted as independent evidence.

**D. Graph relationships**
- sequel, prequel, parent, side story, alternative version, adaptation, spin-off, same franchise and shared universe;
- canonical target identity and relation provenance;
- confidence and conflict state.

Franchise grouping must use this graph, not title-prefix guesses.

### 3.2.1 Active production catalogue read boundary

A production recommendation request must not assemble its index, item-profile map and hard-eligibility metadata from separate catalogue reads. Schema-v3 immutable generations hash all three content layers (ItemProfiles, bounded source coverage and source-attributed eligibility facts) into one generation ID.

`PostgresProductionCatalogueRepository.readActiveGenerationSnapshot()` reads the identity revision, active pointer and generation payload in one repeatable-read, read-only transaction. It returns an explicit `empty`, `stale` or `ready` result. A stale pointer returns no generation payload; a missing or tampered generation fails closed. The generation's identity revision and hash are checked against the pointer and stored row.

`createProductionCatalogueRuntimeContext()` validates that snapshot again and materialises the `LocalAnimeIndex`, `itemProfilesById` and `eligibilityMetadataById` from that same immutable generation. It attaches the exact generation ID to eligibility records only after the content hash is validated. Recommendation callers should use these paired structures together; they must not combine maps from different generations or retain raw AniList responses as a second source of truth.

This is a read-only integration boundary. It does not apply database migrations, crawl providers, persist generations, activate a generation or expose an HTTP route. The asynchronous `runProductionRecommendation()` adapter composes this catalogue context with `RecommendationFeedbackService.buildPreferenceSnapshot()`. It passes the verified preference profile and aggregates from one consented ledger revision into the single `recommendAnime` service. If no consented, revision-verifiable snapshot is available, it uses an empty cold-start profile instead of stale or independently fetched evidence. Scoring and freshness/list/explanation policies remain explicit; this adapter does not introduce calibrated production weights. When a consented preference snapshot is used, the adapter re-reads the ledger after scoring and discards the result if consent was withdrawn or the ledger revision changed during scoring. Cold-start results remain available when no preference snapshot was used.

### 3.2.2 Bounded production catalogue collection

`collectBoundedProductionCatalogue()` is the collection stage between the one-page AniList source and the production snapshot builder. It accepts explicit bounded sort slices, follows `hasNextPage` sequentially, records every page observation, deduplicates provider IDs, and then rehydrates the sorted exact ID set through the bounded batch adapter. Discovery-page payloads are not reused as canonical build records because the same anime may have been observed at different times across slices.

Each configured slice is limited to at most 5,000 observations. Reaching its configured maximum while `hasNextPage` remains true is recorded as `hasMoreBeyondWindow`; the coverage manifest explicitly remains a bounded discovery cohort, not an exhaustive catalogue. Any page failure, metadata mismatch, missing exact ID or malformed hydration batch aborts the collection and returns no partial result.

The collection stage returns only the rehydrated `AnimeDetailRecord[]` and reconciled `ProductionCatalogueCoverage`. It does not resolve identities, persist a generation, activate a generation, run on a schedule or call a route. An explicitly configured caller may pass its result into the existing identity/snapshot/persistence orchestration after operational prerequisites are reviewed.

### 3.2.3 Non-writing production catalogue preview

`previewProductionCatalogue()` consumes a collected record batch and its coverage manifest, reads one resolved-identity snapshot and builds/validates the immutable schema-v3 generation. It returns the content-addressed generation ID/hash, identity revision, inclusion/exclusion diagnostics and whether any configured discovery slice ended at its bounded window.

The preview function has no catalogue repository dependency and cannot persist or activate. It is the dry-run boundary for reviewing the result of collection before a separately approved persistence/activation operation. A preview's identity revision may become stale later; the existing activation compare-and-swap remains mandatory and must reject stale revisions.

`configuredWindows: "fetched-through-end"` means only that each configured slice reported no further page inside the fetched window. It does not mean the entire AniList catalogue has been discovered. `previewBoundedProductionCatalogue()` composes the collector and preview builder into one non-writing pipeline: bounded discovery → exact-ID hydration → one resolved-identity snapshot → validated schema-v3 preview. It exposes collection and build diagnostics but has no catalogue repository, persistence, activation or scheduler dependency. A collection failure short-circuits before identity lookup.

### 3.2.4 Production recommendation request orchestration

`recommendFromProductionCatalogue()` is the backend request adapter that joins the validated active catalogue runtime context, the consent-verified preference snapshot and the unified `recommendAnime()` service.

It builds the preference snapshot using the exact ItemProfiles from the supplied catalogue generation and the request's `now` timestamp. If consent is absent or the ledger cannot provide a stable revision, it creates an empty content-only preference context; it never falls back to stale personal evidence. A consented snapshot with a mismatched revision or timestamp is rejected.

The adapter passes the runtime's index, ItemProfile map, eligibility map and generation ID together, along with the explicit eligibility freshness policy and user state. It returns the catalogue generation/identity revision and preference ledger revision/personalisation mode alongside the service result. Scoring, list and explanation policies remain explicit injected dependencies; there is no default ranker or uncalibrated production weight set.

This is a backend composition boundary only. It does not expose an HTTP route, mutate the ledger, write the catalogue or activate generations.

### 3.3 User preference model

Represent a user as a collection of evidence-backed preference profiles rather than a single genre-weight map.

**Preference evidence priority**
1. Explicit ratings and direct like/dislike controls.
2. Reason-coded feedback (e.g. “too slow”, “not enough romance”, “too dark”).
3. Starts, sustained progress, completion, rewatch and deliberate saves.
4. Planning and watchlist additions as weak intent signals.
5. Meaningful recommendation impressions and detail opens as low-weight context.
6. Non-interaction contributes no negative preference.

Completion is evidence of consumption/commitment, not proof of enjoyment. A drop only indicates a negative preference when accompanied by an explicit reason or repeated, sufficiently clear pattern. Pause, schedule interruption and “not now” must not poison the taste profile.

**Profile layers**
- `stable`: long-term preferences with slow decay.
- `recent`: recent viewing and interaction patterns with faster decay.
- `session`: current request/session intent.
- `clusters[]`: concurrent interests (e.g. romance chemistry, tactical action, atmospheric mystery), each with strength, evidence count, uncertainty and recency.
- `avoidances[]`: explicit dislikes and user-defined hard/soft exclusions.
- `noveltyTolerance`: estimated cautiously from actual exploration and acceptance outcomes.
- `profileConfidence`: evidence coverage by dimension, not one global confidence number.

Use evidence-weighted aggregation. Empty time windows contribute no fabricated neutral vector. Shrink sparse estimates towards transparent population priors, and keep uncertainty high until enough evidence exists.

#### 3.3.1 Coherent consented preference snapshot

The feedback service exposes a single `buildPreferenceSnapshot` operation for recommendation callers. It reads one consented ledger revision, projects preference evidence once, and builds both the versioned user profile (time-window evidence, clusters and dimension coverage) and the stable/recent/session directional aggregates from that exact evidence array and the same `asOf` timestamp and aggregation policy.

The result carries the verified ledger revision and `asOf`. The service re-reads the ledger after projection; a concurrent append causes a bounded retry from a fresh revision, consent withdrawal returns no profile, and sustained mutation abstains rather than returning a mixed or stale context. Callers should pass the returned `preferences` and `aggregates` together to the unified recommendation service, never independently rebuild one half from a later ledger read.

This operation is a deterministic projection only. It does not turn exposure, completion, saves or silence into positive preference, does not blend stable/recent/session horizons into a rank score, and does not change scorer weights. Consent remains the gate for both profile and aggregate output.

## 3.4 Candidate retrieval

Use several independent retrieval channels with per-channel quotas and diagnostics:

1. **Item-neighbour retrieval:** nearest item profiles to highly rated/rewatched/completed anchors, weighted by the strength of the user's evidence.
2. **Feature-index retrieval:** inverted indexes for tags and interpreted dimensions.
3. **Synopsis retrieval:** local lexical retrieval (token normalisation + TF-IDF/BM25 or equivalent) to find thematic neighbours without remote inference.
4. **Taste-cluster retrieval:** retrieve against each meaningful interest cluster, not just the strongest cluster.
5. **Intent retrieval:** match explicit current-session targets and hard constraints.
6. **Graph retrieval:** sequels, prequels, spin-offs and related works when relevant to the request.
7. **Long-tail discovery:** underexposed titles with adequate metadata/evidence and quality signals; avoid equating low popularity with quality.
8. **Editorial/trending/seasonal:** useful discovery channels, but popularity must not dominate personalised retrieval.
9. **Collaborative retrieval (later):** add only after sufficient opt-in interaction volume, with popularity-bias and privacy checks.

Deduplicate by canonical identity, preserve all source attributions, enforce quotas so one provider/page cannot monopolise the pool, and record generator failure/degradation. Retrieval must expose pool size, unique items, source contribution and recall against evaluation targets.

A local item index is preferred over repeatedly requesting a few genre-filtered provider pages. External providers hydrate/update the catalogue; they should not be the only search engine for every recommendation request.

### 3.5 Eligibility and constraints

Apply deterministic eligibility before ranking:
- already watched/completed, hidden, blocked or explicitly rejected items according to user settings;
- invalid/unresolved identity duplicates;
- explicit format, runtime, episode-count and release constraints;
- content exclusions and age settings;
- availability only when region, provider and freshness are verified.

“Not now” is a temporary suppression, not a permanent dislike. “Already seen” should reconcile the user's library rather than lower taste affinity.

Unknown availability is `unknown`, not `available`. Unknown metadata should be surfaced as uncertainty or handled by a clearly documented permissive policy.

### 3.6 Ranking and outcome prediction

Keep distinct outputs:

- `relevanceScore`: estimated match to the request and user's preferences.
- `evidenceCoverage`: how much of the relevant item profile is actually known.
- `uncertainty`: how uncertain the match estimate is.
- `predictedStart`, `predictedSatisfaction`, `predictedCompletion`: separate outcome estimates, only emitted when enough evidence supports them.
- `novelty`: distance from known interests, not a proxy for quality.
- `riskSignals`: possible friction (length, tone, pacing, content) grounded in user preferences and item evidence.

Initial ranking should use interpretable deterministic feature contributions. Do not lock final weights in the design phase: calibrate them using a real benchmark and inspect each feature's marginal contribution. Normalise component scales and verify that the total weight budget is valid. Missing features must be masked/renormalised or uncertainty-penalised according to a tested policy, not assigned a positive default.

Use a multi-interest mixture: a candidate may match one cluster strongly without matching the user's entire history. Explicit intent changes the mixture for that request. Stable taste remains a separate signal.

Community quality is a weak prior with shrinkage and confidence; popularity and score must not swamp personal fit. Completion likelihood must never stand in for satisfaction.

### 3.7 List optimisation

Ranking produces item scores; a separate list optimiser creates a useful list.

Use:
- graph-aware franchise and sequel caps;
- graded feature-space diversity (not binary “shares any tag”);
- controlled novelty/serendipity slots;
- temporary fatigue damping;
- minimum relevance thresholds for exploration;
- user intent exceptions (e.g. a franchise-next request may deliberately include several related entries).

Use a transparent method such as maximal marginal relevance or a constrained greedy optimiser. Preserve the original relevance score and record every list-level adjustment. Do not use title-prefix heuristics to infer franchise membership. The first deterministic MMR implementation now uses confidence/coverage-weighted shared feature evidence, optional graph-based franchise caps and explicit caller-supplied policy values; it does not set or calibrate production diversity weights. Preference-profile candidate retrieval also uses breadth-first admission when its bounded pool truncates: candidates matching more distinct positive preference features are admitted before narrower matches, with stable canonical IDs breaking ties. This is a retrieval-capacity policy, not a relevance score, and does not blend feature magnitudes or calibrate ranking weights.

### 3.8 Explanation contract

Every recommendation should be explainable from stored evidence:
- positive matches (specific dimensions or anchor titles);
- context match (if the user supplied intent);
- novelty/adjacency label;
- friction/unknowns that may matter;
- evidence coverage and confidence.

Do not say “you will love this”, “very strong match” or “likely to finish” from an uncalibrated score. Explanations must not invent facts about a series or claim that a user likes something based on mere exposure. Matched feature evidence now carries the candidate's source references and the preference source-event IDs that contributed to its aggregate; taste clusters also retain the selected supporting like-event IDs, so later explanations can be audited back to their evidence. A deterministic explanation builder now emits structured reason codes, provenance and caveats without generating unsupported natural-language claims. The versioned backend orchestration facade composes retrieval, eligibility, preference matching, ranking evidence, an injected scoring policy, list optimisation and explanations; unresolved hard-constraint evidence is excluded from scoring. Impression persistence remains a separate ledger operation.

### 3.9 Feedback and outcome ledger

Use an append-only, consent-aware event model with stable identifiers. Displayed recommendation sets are appended atomically as one ledger revision; a concurrent consent withdrawal or ledger mutation rejects the entire batch rather than leaving partial impressions:

- `impression`: recommendation set ID, item ID, rank, position, timestamp, visible duration, request/task, context, retrieval sources and engine version.
- `open`, `save`, `start`, `progress`, `complete`, `rewatch`, `drop`.
- `explicit_rating`, `like`, `dislike`, `reason_feedback`, `not_now`, `already_seen`.
- optional satisfaction prompt with low-friction controls.

Events should link to the exact impression and engine version where possible. Preserve repeated impressions; do not deduplicate all events by anime ID and event type. Keep exposure distinct from engagement. Support correction/undo, export, retention limits and deletion. Prefer local-first operation until account sync is explicitly enabled. The first implementation uses an origin-local IndexedDB adapter with atomic event writes, revision checks, explicit bounded retention and deletion of derived profile caches; a service boundary now projects consented events into the existing preference-profile builder, revision-caches deterministic preference evidence, exposes a revision-verified impression-outcome attribution read model and supports validated full-ledger export/import. It does not provide account sync. A separate browser-storage capability utility reports approximate quota/usage and persistence status; requesting persistent storage is explicit and never happens during diagnostics. Profile construction also verifies that the ledger revision remains unchanged after building; if another tab mutates the ledger it retries from the latest snapshot, and if consent is withdrawn it returns no profile.

The ledger now has a deterministic outcome-attribution projection: it joins only interactions linked to each exact impression, preserves event chronology and time-to-first-interaction, and separates engagement, explicit like/dislike, ratings and reason-coded friction. Exposures with no linked interaction remain unlabelled; drop, not-now, already-seen and ratings are not silently converted into dislike/like labels. Retracted events and exposures are excluded, and attribution is empty when learning consent is inactive.

### 3.10 Optional AI boundary

AI is not part of the ranking critical path.

Permitted future uses:
- parse free-text intent into a strict schema;
- assist with cached semantic feature extraction;
- draft explanations from already stored evidence.

All outputs must be schema-validated, provenance-tagged, confidence-scored and cached. Invalid or unavailable AI falls back to deterministic logic. No paid inference is required for normal recommendations. Any local model is optional and must justify its hardware, latency and maintenance cost.

## 4. Evaluation programme

No new engine becomes the default because it has more features or performs well on a tiny synthetic benchmark.

### Consented behavioural outcome evaluation

The event ledger has a separate descriptive evaluator. It consumes only the consent-aware impression-attribution projection and reports exposure/interaction denominators, open/save/start/completion/drop rates, explicit like/dislike/mixed feedback, explicit-rating counts, median time-to-first-interaction and reason-code counts. Reports can be segmented by task, engine version, displayed position and retrieval source.

This is an observational report, not the human relevance benchmark. It does not create relevance labels, infer satisfaction from completion, convert silence or drop into dislike, average ratings from unlike scales, estimate causal effects, or calibrate ranking weights. The current ledger has no cross-user cohort identity, so results describe the consenting local ledger only and cannot establish population-level effects or statistical significance. Group rates and reason details are withheld below a configurable exposure floor (default 20); this is a reporting guard, not a claim of statistical power. Retrieval-source groups overlap when an impression has multiple contributing channels and must not be summed.

Consumers that already hold the feedback service should prefer `evaluateRecommendationOutcomesFromService({ reader: service })`. It uses the service's revision-verified `outcomeAttribution()` read model and returns the exact source revision alongside the report. If concurrent writes prevent revision verification, it returns `status: "revision-unverified"` with no report rather than evaluating stale data. The local export CLI remains available for explicit, offline file-based analysis.

To evaluate a local ledger export, place the JSON export produced by the feedback service in the git-ignored `data/recommendation-outcomes/` directory and run:

```bash
npm run benchmark:outcomes:evaluate -- --input data/recommendation-outcomes/<export>.json
```

Optionally set `--minimum-exposures 30`. The command validates the export, rebuilds consent-aware attribution, and writes `data/recommendation-outcomes/outcome-report.json` with restrictive local permissions. It refuses inputs outside the ignored directory and never overwrites an existing report. Keep exports and reports local; do not commit them or add them to reviewer packets.

The human-labelled frozen-catalogue benchmark remains the authority for relevance, retrieval and ranking metrics. Behavioural reports are a complementary operational signal and must not be pooled into blinded human labels.

### Baselines
- popularity / community-score baseline;
- genre/tag weighted baseline;
- strongest legacy production ranker;
- legacy V3 ranker invoked directly;
- new content-only model;
- new hybrid model when interaction data permits.

### Offline protocol
- chronological train/validation/test splits;
- all item features and metadata snapshots restricted to information available at prediction time;
- per-user and per-item leakage checks;
- repeated-seed confidence intervals where applicable;
- separate cold-start, sparse-history, long-tail, multi-interest and explicit-intent slices;
- evaluate candidate recall before ranking.

### Metrics
- relevance: Recall@K, nDCG@K, MRR and graded nDCG from adjudicated 0–3 relevance ratings, reported separately for raw relevance rank and final list position;
- retrieval: candidate recall, unique catalogue reach and source contribution;
- list quality: graded intra-list diversity, novelty, serendipity and franchise redundancy;
- calibration: Brier score / reliability curves for actual probability outputs;
- outcomes: start, sustained progress, completion and explicit satisfaction separately;
- descriptive consented-outcome reports: interaction/open/save/start/completion/drop rates, explicit preference coverage, time-to-first-interaction and reason-code breakdowns, segmented by task, engine version, displayed position and retrieval source when sample floors are met.
- bias: popularity distribution, exposure concentration and long-tail exposure;
- operations: latency, provider degradation and reproducibility.

Do not call unique IDs within one already-deduplicated top-K list “catalogue coverage”. Catalogue coverage is measured across many users/requests against the eligible catalogue. Binary tag-disjointness is not a sufficient diversity metric.

Synthetic personas and hand-curated fixtures are valuable for regression tests and edge cases, not proof of real-world relevance. Online A/B tests or interleaving require adequate sample size, consent and guardrail metrics; do not run them prematurely.

### Release gates
A release candidate must:
1. beat or remain acceptably close to the strongest baseline on nDCG and Recall at agreed K values;
2. improve at least one meaningful product outcome without unacceptable regressions in other slices;
3. improve or preserve candidate recall and long-tail reach;
4. avoid watched/duplicate/blocked results;
5. report calibrated probabilities only when calibration is demonstrated;
6. pass deterministic, property, migration and provider-failure tests;
7. meet latency and privacy requirements;
8. remain behind a versioned feature flag until reviewed.

## 5. Implementation phases

### Phase R0 — Legacy audit and benchmark
- Trace every live recommendation entry point and feature flag.
- Map all legacy files, dependencies, storage and event paths.
- Run the actual legacy rankers, not proxy approximations.
- Record current metrics and known bugs.
- Freeze representative fixtures and catalogue snapshots.

### Phase R1 — Domain contracts and evidence model
- Define versioned item profile, user profile, request, candidate, ranked result and impression contracts.
- Implement evidence/provenance and missingness semantics.
- Build pure functions and property tests.

### Phase R2 — Item index and retrieval
- Build local feature and lexical indexes.
- Add graph-aware retrieval.
- Implement per-channel quotas, deduplication and retrieval diagnostics.
- Measure candidate recall.

### Phase R3 — Multi-interest profile and deterministic ranker
- Build stable/recent/session profiles and interest clusters.
- Add request-specific intent blending.
- Implement interpretable scoring and uncertainty.
- Separate satisfaction, start and completion estimates.

### Phase R4 — List optimisation and feedback
- Add graph-aware diversity and novelty.
- Implement consent-aware impression/outcome ledger.
- Link events to recommendation-set and engine versions.

### Phase R5 — Evaluation and controlled rollout
- Expand temporal benchmarks and slice coverage.
- Compare with actual legacy rankers.
- Shadow-run before user-visible rollout.
- Enable gradually with rollback.

### Phase R6 — Optional learned/collaborative enhancements
- Only after data sufficiency is demonstrated.
- Compare content-only and hybrid variants.
- Add local/remote semantic models only if they produce measurable gains worth their costs.

## 6. Initial legacy code disposition

**Preserve concepts, rewrite contracts and implementation:**
- item fingerprints and feature taxonomy;
- user preference vectors and multiple taste clusters;
- viewing intent and session context;
- candidate generation and source attribution;
- completion/friction/drop-risk concepts;
- fatigue and novelty controls;
- behaviour event semantics;
- recommendation explanations and evaluation metrics.

**Do not migrate unchanged:**
- parallel legacy/V3 production paths and auto-switching feature flags;
- fixed blends that include empty/neutral windows;
- hard-coded availability values;
- title-prefix franchise detection;
- browser-only capped feedback as the only event ledger;
- uncalibrated confidence labels and outcome probabilities;
- synthetic V3 proxy as a production quality gate;
- AI reranking as a required dependency.

## 7. Immediate next engineering task

Complete the R0 audit before implementing the new ranker:
1. enumerate every recommendation route, service and UI caller;
2. identify actual default/feature-flag behaviour;
3. inspect fingerprint builders, feature definitions, confidence logic and vector similarity;
4. inspect candidate retrieval sources and catalogue limits;
5. inspect user-vector aggregation, clusters, drift and intent handling;
6. inspect event storage, impression attribution and outcome links;
7. run and repair the evaluation harness;
8. produce a keep/rewrite/drop matrix with test coverage.

The first implementation should be the typed domain contracts plus tests, not a large scoring function.


## Local candidate-recall evaluation

After compiling human relevance labels and saving retrieval results for the same query set, run:

```bash
npm run benchmark:recall:evaluate -- \
  --snapshot data/benchmarks/catalogue-snapshots/<snapshot>.json \
  --compiled-labels data/benchmarks/annotations/<benchmark>/compiled-relevance.json \
  --retrieval-runs data/benchmarks/annotations/<benchmark>/retrieval-runs.json
```

The evaluator checks benchmark and snapshot identity, query-task alignment, candidate membership and retrieval audit sidecars. It reports final candidate recall, pre-quota channel recall, post-quota channel recall, relevant losses at quota/global-cap stages, channel-exclusive contribution, overlap, anchor exclusions and bounded-scan warnings.

It deliberately does not calculate Recall@K or MRR: retrieval admission order is not a relevance rank. Ranking metrics are computed separately for pre-optimisation relevance rank and final MMR list position, using compiled 0–3 human grades, constraint-fit outcomes and explicit judgement-coverage diagnostics. Ranking metrics still require complete adjudicated labels for the exact frozen pool.
