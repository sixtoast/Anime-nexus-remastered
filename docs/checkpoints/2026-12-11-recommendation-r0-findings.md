# Recommendation R0 audit checkpoint — 2026-12-11

**Status:** Initial code-path and core-module audit; not yet a complete audit or benchmark.
**Legacy repository:** `sixtoast/animenexus-lan15`
**Remastered repository:** `sixtoast/Anime-nexus-remustered`

## 1. Production path map (verified)

| Layer | Legacy file | What it does | Audit status |
|---|---|---|---|
| Multi-provider discover API | `app/api/recommend/route.ts` | Genre-first AniList lookup, then AniList discover, Shikimori, MAL Official, Simkl and static fallback. Returns the first non-empty source. | Not a personalised ranker. It is a discovery fallback endpoint. |
| Candidate pool API | `app/api/recommend/pool/route.ts` | Accepts up to 200 client-supplied watchlist entries and calls `generateCandidatePool`; returns candidates and source labels. | Candidate generation only; rank occurs elsewhere. |
| Candidate facade | `lib/recommend-candidates.ts` | Feature-flagged V3 pool with V1 fallback. | Production integration point. |
| Rank facade | `lib/recommend-rank.ts` | Feature-flagged V3 ranker with V2 fallback; V2 remains the default when V3 is not enabled. | Production integration point. |
| V3 candidate generator | `lib/intelligence/recommendation/candidates-v3.ts` | Builds a multi-source pool, fingerprints candidates and merges sources. | Rewrite/adapt after tests and retrieval audit. |
| V3 ranker | `lib/intelligence/recommendation/ranker-v3.ts` | Blends stable taste, active cluster, emerging taste, intent, fingerprint, source agreement, completion, community score, availability, fatigue and drop risk. | Significant correctness issues below. |
| Fingerprint builder | `lib/intelligence/items/fingerprint-builder.ts` | Derives emotional/narrative/experience/style features from tags, genre, synopsis regexes and structure. | Preserve taxonomy concepts; rebuild evidence semantics. |
| Preference vector | `lib/intelligence/preference/user-preference-vector.ts` | Stable/medium/recent/session vectors from watchlist status and recency. | Rebuild evidence weighting and missingness. |
| Recommendation feedback | `lib/recommend-feedback.ts` | Browser localStorage event list plus Nexus event emission. | Replace as the authoritative event ledger. |

The V3 candidate generator and ranker are connected through feature-flagged facades; the existence of V3 modules alone does not mean every user or route is using V3. The legacy repository also contains separate mood, taste and recommendation-lab surfaces; their complete call graph still needs tracing.

## 2. Confirmed correctness and design findings

### R0-01 — V3 weight budgets exceed one

In `lib/intelligence/recommendation/ranker-v3.ts`:

- Standard V3 weights sum to **1.14**.
- Explicit-intent V3 weights also sum to **1.14**.
- The final result is clamped to 0–1.

This can compress distinctions through saturation and makes the score difficult to interpret as a normalised weighted blend. The empty-shelf intent weights sum to 1.00. Do not simply rescale weights without testing feature contributions and score distributions.

### R0-02 — Availability is a fabricated constant

The V3 ranker sets `const availability = 0.55` for every candidate. This is not a provider/region/plan availability lookup. It adds no useful per-item information and must not be displayed as verified availability or used as a ranking feature in this form.

### R0-03 — “Source agreement” is candidate-source overlap

V3 candidate merging increments `sourceAgreement` from the number of candidate-generator channels that retrieved the same anime. The ranker then maps that count to a score. This is not independent confirmation that catalogue facts agree across providers. Rename it to candidate-channel overlap if retained, or remove it from quality/evidence confidence.

### R0-04 — Empty preference windows become neutral vectors

`normalizeAccum` fills dimensions with 0.5 when a window has no evidence. `blendUserVector` then blends stable, medium-term, recent and session vectors using fixed weights. An empty window therefore participates as a neutral signal rather than contributing no evidence. The remastered model must carry per-dimension evidence/coverage and mask absent windows.

### R0-05 — Completion is treated as positive taste evidence

`interactionStrength` assigns completed entries a strength of 1.0, while the preference vector has no explicit rating/satisfaction input. Completion indicates consumption/commitment, not necessarily enjoyment. Preserve completion as an outcome feature, but do not equate it with positive taste evidence.

### R0-06 — Drop status is automatically negative

Dropped entries receive a negative interaction strength (`-0.35`, or half that amount based on progress) without requiring a reason. This can encode schedule interruption, wrong timing or other non-taste reasons as dislike. Negative preference should require explicit reason or a repeated, sufficiently clear pattern.

### R0-07 — Fingerprint structure invents values for missing facts

`applyStructure` assigns values such as commitment 0.45, episodic/serialised 0.5, story completeness 0.55 and franchise commitment 0.35 when source data is missing. These values are mixed into similarity as if they were measured. The new model must represent unknown separately from an authored prior and track coverage.

### R0-08 — Fingerprint confidence is formula-derived, not calibrated

`computeFingerprintConfidence` derives confidence from evidence weights using a fixed formula, then applies source-based boosts/caps. It does not establish empirical correctness. The UI must not present this as a calibrated probability. Confidence needs validation against human-reviewed labels and per-dimension coverage.

### R0-09 — Synopsis rules are broad semantic proxies

`synopsisHints` maps broad keyword/phrase patterns to dimensions (for example, “slow-burn” to mystery and “samurai/swordsmanship” to military). The output is marked as synopsis heuristic and down-weighted, which is useful provenance, but the resulting semantic assignments can still be wrong. Retain only as weak evidence with tests and an abstain path; do not treat them as verified anime facts.

### R0-10 — Feedback is not append-only and has destructive semantics

`lib/recommend-feedback.ts`:
- stores only the latest 80 local events;
- removes an earlier event with the same anime ID and event kind when a new one is written;
- records shown/opened/accepted/rejected, but not the complete start/progress/complete/rewatch outcome lifecycle in this ledger;
- `rejectedAnimeIds()` treats every rejection as a permanent exclusion, including reasons such as `not_now` and `already_seen`.

This is useful as a prototype interaction helper, not as the authoritative user-feedback history. The remastered event ledger must preserve repeated impressions, separate exposure from engagement, and model temporary suppression, library reconciliation and dislike as different actions.

## 3. Keep / rewrite / discard direction

| Legacy capability | Decision | Reason |
|---|---|---|
| Multi-dimensional fingerprint taxonomy | Keep concepts; rewrite contracts and extraction | Valuable dimensions, but unknowns, evidence and confidence need stronger semantics. |
| Stable/recent/session preference concepts | Keep concepts; rewrite aggregation | Multiple time horizons are useful; empty windows and completion/drop evidence are currently mishandled. |
| Multiple taste clusters and drift | Keep concepts; audit/rebuild | Avoid reducing the user to one dominant genre or cluster. |
| Explicit viewing intent | Keep and integrate with one shared request contract | Intent is a useful first-class product interaction; mood pages must not own separate ranking logic. |
| Multi-source candidate generation | Keep the channel idea; rebuild retrieval and diagnostics | Provider/channel fallback is useful but source overlap is not provider agreement. |
| Availability bonus | Discard current constant | Not real availability evidence. |
| Current local feedback list as sole history | Replace | Capped, deduplicated and conflates temporary rejection with permanent exclusion. |
| Completion likelihood | Keep as a separate outcome estimate only after calibration | It must not stand in for satisfaction or preference. |
| Title-prefix franchise matching | Discard | Use canonical graph relationships with provenance. |
| Legacy API discovery fallback | Retain selectively behind provider adapters | It is not a substitute for a local candidate index or personalised ranker. |

## 4. UI integration implications

The remastered UI already has a landing page and a source-attributed anime detail page. Neither is currently connected to a recommendation domain service or persistent personal library.

Do not connect these surfaces directly to the legacy endpoints. First define a provider-neutral, versioned application contract:

- Request: task, explicit intent, hard constraints, soft preferences and user/profile context reference.
- Result: canonical anime identity, relevance, evidence coverage, uncertainty, grounded explanation, risk/unknowns and impression ID.
- Actions: open, save, start, progress, complete, rewatch, explicit like/dislike with reason, and temporary “not now”.
- Presentation: the UI chooses the existing editorial composition; it does not calculate ranking or infer semantic anime facts.

The first integration should be one vertical slice in the current visual language, with an empty-profile fallback and explicit intent. The full ranker should not be implemented before candidate retrieval and evaluation baselines are understood.

## 5. Still to inspect before R0 is complete

- All imports/call sites of `rankRecommendations`, `generateCandidatePool` and `rankRecommendationsV3`.
- Mood routes and their actual request/session-dial behaviour.
- Full fingerprint taxonomy and source weights, including deep-tag ingestion.
- Taste cluster/drift/novelty/fatigue/drop-signature modules.
- Candidate channel page limits, overlap, deduplication and catalogue recall.
- Actual V2 and V3 production evaluation scripts, fixtures and leakage risks.
- Identity resolver and relation graph; confirm how canonical identity and franchise links are used in candidate generation.
- Legacy watchlist persistence, export/import and OAuth sync security before migration.

## 6. Validation status

This checkpoint is based on direct source inspection of the files listed above. No legacy benchmark, local test suite, typecheck or production build was run as part of this audit. Findings are source-level observations, not measured offline performance results.

## Next action

Finish the legacy recommendation call graph and candidate-retrieval/evaluation audit, then define typed contracts in the remastered repository. Do not port the legacy ranker wholesale.


## 7. Additional production-path findings (follow-up inspection)

### R0-11 — Mood discovery is a separate retrieval/ranking path

- `app/mood/[slug]/page.tsx` calls `getMoodCandidatesBySlug` directly.
- `lib/mood-candidates.ts` retrieves from Shikimori, MAL, Simkl, TMDB, optional curated/static pools, AniList tags/genres, Jikan genres and a top-discover fallback.
- It deduplicates using `ensureNexusId(identityFromAnime(...))`, then performs its own initial ordering using `fingerprintIntentFit * 0.7 + moodMatchScore * 0.3`.
- `components/MoodFeedClient.tsx` calls `rankRecommendationsV3` directly whenever an `experienceSlug` is present. This bypasses the shared `rankRecommendations` facade and its V3 feature-flag decision.
- The same client can optionally call `rankWithSemanticJudge` when AI is configured.

This means mood discovery currently has its own candidate retrieval and initial intent ordering, followed by a direct V3 client rank. The shared recommendation service must unify these behaviours through request/task configuration. AI semantic judging must remain optional, bounded and non-essential; the deterministic result must work without it.

### R0-12 — Mood fallback pool contains provider-specific identity assumptions

`lib/mood-candidates.ts` maps Jikan rows into the shared `Anime` shape with `anilist_id: 0`, while using the MAL ID as `id`. The mood deduper subsequently calls the legacy identity resolver. This is exactly the kind of provider-ID ambiguity the remastered canonical identity layer must eliminate. An unresolved external ID must remain explicitly unresolved; never manufacture a provider ID or imply that MAL ID equals AniList ID.

### R0-13 — Recommendation V3 activation is inconsistent by surface

`lib/intelligence/recommendation/feature-flag.ts` describes an auto mode that enables V3 after three completed entries or six total shelf entries. The normal rank facade honours that feature flag, but the mood client directly invokes V3 for explicit mood requests. The lab can also inspect/force versions.

The new architecture should not copy this split. One versioned domain service owns ranking; each UI surface supplies a task and intent, while controlled feature flags choose the engine version centrally.

### R0-14 — Synthetic lab inputs are not production outcome evidence

`components/dev/RecommendationLab.tsx` builds comparison candidate sets from current watchlist entries and synthetic persona entries. This is useful for regression probes and edge-case coverage, but it cannot establish real-user recommendation quality or replace a chronological holdout benchmark.



## 8. Follow-up audit: taste, fatigue, identity and evaluation

### R0-15 — V3 cluster recency is currently broken

In legacy `lib/intelligence/taste/taste-clusters-v3.ts`:

- `lastActive` is calculated with `Math.max(...memberTimestamps, now)`. Since `now` is always included, the result is always at least the current time.
- `ageDays` therefore cannot become positive, so the `declining` and `dormant` states cannot be reached through this calculation.
- Cluster membership weight uses `Math.abs(interactionStrength(entry))). Negative/drop evidence is converted into positive cluster membership instead of being excluded or modelled as a separate aversion signal.
- Cluster confidence is a hand-authored function of member count and summed interaction strength, not a calibrated probability.
- When a cached fingerprint is missing, `entryToFp` constructs one from a sparse watchlist entry and uses `anilist_id: e.id`, which assumes the watchlist numeric ID is an AniList ID.

**Decision:** preserve multi-interest clustering and its explainable representative titles; rewrite membership evidence, recency, identity and confidence. Add tests that prove dropped titles cannot strengthen positive clusters and dormant clusters actually become dormant.

### R0-16 — Novelty tolerance mixes outcomes with weak proxies

In `lib/intelligence/preference/novelty-tolerance.ts`:

- Long completed series add positive novelty tolerance, although series length is not the same as semantic novelty.
- A planning shelf of five or more adds positive novelty evidence without an observed start or satisfaction outcome.
- `rec_open` is treated like `rec_accept` when counting exploration acceptance.
- Generic detail opens and searches add novelty evidence, even though they do not establish willingness to watch unfamiliar material.
- Completed/dropped samples use `slice(-12)` / `slice(-8)` without sorting by event or update timestamp in this function.
- The score uses fixed additive increments and the reported confidence is a formula of evidence count, not calibrated against future behaviour.

**Decision:** retain the idea of a novelty/exploration preference, but derive it from explicit exploration exposure → start → progress/satisfaction outcomes. Separate willingness to inspect a title from willingness to watch it, and keep uncertainty high when evidence is sparse.

### R0-17 — Fatigue implementation does not measure exposure as its comments imply

In `lib/taste-fatigue.ts`:

- The code reads `exposure` and `rec_shown` events, but discards every event (`void ev`); actual impressions therefore do not contribute to saturation.
- Saturation is based mainly on recent watchlist updates/status weights and generic behaviour-event weights.
- Per-tag saturation is divided by the maximum score among the user's tags. This is relative to the user's most frequent tag, not a calibrated absolute exposure rate.
- `formatCounts` is collected but not used by `fatigueForAnime`.
- The ranker converts fatigue into coarse stepwise multipliers, which can create abrupt score changes around thresholds.

**Decision:** preserve temporary fatigue as a separate, reversible list-level adjustment, not dislike. Rebuild it from timestamped impression and consumption events with decay, per-dimension coverage and smooth bounded adjustment. Missing impression data must mean unknown/no adjustment, not zero fatigue certainty.

### R0-18 — Drop signatures infer aversion without reasons

In `lib/drop-signatures.ts`, signatures are built from all dropped shelf entries. A minimum count helps reduce one-off noise, but there is no drop-reason filter, no distinction between temporary interruption and dislike, and no comparison against an exposure/start denominator for the same dimensions. The resulting reason text says the user dropped several titles of a dimension even where the system only knows the shelf status.

**Decision:** retain reason-coded negative preference as a concept. Do not migrate the current unqualified drop-derived aversion penalties as-is. Explicit reasons (e.g. too slow, too dark, poor romance, wrong timing) should be dimension-specific; unknown reasons should not automatically create dislike.

### R0-19 — Identity resolver has a confirmed unsafe fallback

In `lib/anime-identity.ts`:

- `identityFromAnime` sanitises unrecognised source values (including `jikan`) to `anilist`, then falls back to `anime.id` when `anime.anilist_id` is absent. A Jikan/MAL-native row can therefore be mislabelled as an AniList ID.
- `ensureNexusId` ends by manufacturing `anilist:0` when no supported provider ID exists.
- `mapId`/ `withMapping` allow a title-match mapping with confidence >= 0.95 to populate a provider ID field, while `isAuthoritativeMapping` always says title-match mappings are non-authoritative. These policies conflict and can silently promote a title-only match into an ID field.
- The identity structure has a mapping trail, which is worth preserving, but it is not itself a persistent, conflict-resolving canonical identity graph.

**Decision:** preserve provider-specific IDs, provenance and explicit unresolved imports. Rewrite the resolver around typed provider IDs, canonical entity IDs independent of any provider, mapping evidence, conflict states and human/automated review. No zero IDs, no implicit source coercion, and no title-only auto-merge.

### R0-20 — Current evaluation metrics are useful primitives, not a valid evaluation protocol

In `lib/intelligence/evaluation/metrics.ts`:

- Recall@K, binary NDCG, MRR, precision and tag-disjoint diversity are basic metric helpers.
- `catalogueCoverage` measures uniqueness in the returned top-K relative to K/catalogue size; it does not measure how much of the catalogue retrieval can reach across users or sessions.
- `noveltyOfList` is simply an alias for tag-disjoint intra-list diversity, not novelty relative to the user's history or catalogue popularity.
- Calibration uses mean absolute error on binary outcomes; it does not report Brier score, reliability bins or uncertainty intervals.
- The tests validate arithmetic on small fixed examples. They do not validate chronological splitting, candidate recall, metadata leakage, user-level generalisation or recommendation satisfaction.

The `default-on-gate.ts` correctly refuses to enable production default from offline results alone. However, this is only a guard; the inspected files do not establish that a complete real-user outcome evaluation has been run.

**Decision:** retain tested metric primitives where useful, but build a reproducible chronological evaluation harness with candidate-generation recall, graded outcomes, per-task and cold-start slices, popularity/exposure bias, uncertainty and repeatable baseline comparisons. Synthetic personas remain regression fixtures, not evidence of real-world quality.

### R0-21 — Fingerprint catalogue is local-first but browser-bound and small

In `lib/intelligence/items/fingerprint-catalogue.ts`:

- The index is a process-memory map with optional browser localStorage hydration/persistence.
- Only the newest 400 entries are persisted.
- Nearest-neighbour retrieval is brute-force over the in-memory set and documented as suitable for hundreds of entries.
- The persisted catalogue is not a durable, shared server-side index, and a server render begins with its own empty process memory unless separately populated.

**Decision:** preserve local-first and dependency-light retrieval for offline/personal use, but design a versioned repository abstraction so catalogue indexing can run server-side and/or locally. Choose an index strategy based on measured catalogue size; do not introduce a vector database or paid embedding service without demonstrated need.

## 9. Updated keep / rewrite summary

| Capability | Decision |
|---|---|
| Multi-interest taste clusters | Keep concept; rewrite evidence, recency, identity and confidence |
| Taste drift | Keep concept; rebuild with per-dimension coverage and reliable timestamps |
| Novelty tolerance | Keep concept; rewrite around exploration outcomes, not opens/planning/length proxies |
| Temporary fatigue | Keep concept; rebuild from actual impressions and consumption with decay |
| Drop signatures | Keep explicit reason-coded aversion only; discard unqualified dropped-status inference |
| Provider ID mappings/provenance | Keep concepts; rewrite resolver and canonical graph |
| Fingerprint nearest-neighbour index | Keep local-first retrieval concept; abstract persistence/index and measure scale |
| Current synthetic persona probes | Keep as regression tests; never use as quality proof |
| Current metric helpers | Reuse selected primitives; add a real chronological protocol and outcome metrics |

## 10. Scope and validation boundary

This remains a source-level audit. No legacy application code, remastered application code, UI file, styling, artwork, route or component was modified. No build, typecheck, test suite or benchmark was run. No ranking-quality improvement is claimed.

The audit is now substantially more complete, but the remaining R0 work is to trace all production call sites and provider identity consumers, inspect the complete candidate retrieval/evaluation scripts, and document a concrete baseline protocol before implementation.


## 11. Further verified call-path and evaluation findings

### R0-22 — The synthetic V3 evaluation does not execute the production V3 ranker

In legacy `scripts/recommend-eval.ts`:

- `rankV3Blend` is a hand-written blend of three proxy functions: tag overlap, an evidence proxy and a fingerprint proxy, plus a tag-based completion ratio.
- It does not import or invoke `rankRecommendationsV3`.
- The script itself prints that `v3_blend` is an offline multi-signal stand-in and directs the reader to the recommendation lab for a full-ranker comparison.
- Its holdout is drawn from synthetic personas' completed entries, with other synthetic personas and a fixed catalogue added to the candidate pool.
- Personas with fewer than two completed entries return no holdout and are skipped.
- The calibration MAE printed by the script is a two-row hard-coded smoke calculation, not a model calibration evaluation.

**Decision:** the existing evaluation script can remain a small proxy regression/smoke test, but it must never be cited as evidence that production V3 beats V2. A real benchmark must invoke the exact production engine versions, use time-valid catalogue snapshots and candidate sets, and evaluate real opt-in outcomes separately from synthetic regression fixtures.

### R0-23 — Candidate retrieval remains page-limited, even in V3

In `lib/intelligence/recommendation/candidates-v3.ts`:

- Provider retrieval uses page 1 for trending, popular, top and genre-filtered calls, with per-source limits generally around 20–36.
- Several channels use one genre seed only; the multi-channel count is not broad catalogue coverage.
- The nearest-neighbour step first indexes the newly retrieved candidate pool and current shelf, then searches that same in-memory index. It is not an independent, pre-built full-catalogue retrieval channel in a fresh server process.
- The underlying catalogue index persists only in browser localStorage (maximum 400 entries) and process memory; server-side API execution cannot rely on a user's browser localStorage.
- The pool is truncated to `maxPool` after raw-score sorting, which may remove long-tail candidates before ranking.

**Decision:** candidate retrieval must become a first-class backend subsystem with explicit channel recall diagnostics, pagination/budget policies, canonical-ID deduplication, long-tail coverage and an independently maintained local catalogue index. Keep provider page limits configurable and observable rather than treating a larger requested pool size as proof of broad recall.

### R0-24 — The old application has several recommendation surfaces, not one unified service

Verified legacy paths:

| Surface | Current behaviour |
|---|---|
| `/api/recommend` | General multi-provider discovery fallback; first non-empty source wins. Not personalised ranking. |
| `/api/recommend/pool` | Accepts client-supplied watchlist entries and returns a generated candidate pool. |
| `DiscoveryShelves` | Fetches the pool API and then uses local underrated/blind-spot functions. |
| Mood page + `MoodFeedClient` | Retrieves through `getMoodCandidatesBySlug`, then directly ranks with V3; optional AI semantic judge may reorder. |
| `recommend-rank.ts` facade | Chooses V3 based on feature flag/forced version, otherwise V2. V2 path applies the separate reranker. |
| `RecommendationLab` | Local developer diagnostics, synthetic persona probes and manual engine comparison. |
| `TasteClient` | Builds a descriptive taste story/analytics view from the browser watchlist; it is not itself the recommendation rank service. |
| `WatchlistProvider` | Browser-local watchlist mutations emit several behaviour/outcome signals and mark recommendation acceptance on add. |

This confirms that the legacy product has useful recommendation concepts, but ranking, retrieval, intent and presentation logic are split across multiple call paths. The remastered backend should expose one engine/service contract with task modes, not recreate each legacy path independently.

### R0-25 — Attribution and behavioural storage are prototype-grade

- `lib/behaviour-events.ts` stores a maximum of 400 events in browser localStorage. It has event IDs, timestamps, session IDs, recommendation IDs, source and metadata, which are useful schema concepts, but this is not a durable server-side event ledger.
- `lib/recommend-feedback.ts` stores at most 80 feedback entries and removes an earlier entry with the same anime ID and event kind when a new one is written.
- `lib/recommendation-attribution.ts` stores only the last recommendation set in sessionStorage. A later impression set can replace it before outcomes for an earlier set arrive.
- `WatchlistProvider` writes the primary watchlist to localStorage, so the legacy state is browser-local and not an authenticated cross-device account library.

**Decision:** preserve the useful event fields and explicit event distinctions, but implement an append-only, privacy-aware event repository with stable impression IDs, idempotency keys, event correction/deletion controls and clear retention rules. Keep the browser as an offline cache/queue if desired, not the authoritative history.

## 12. R0 status and remaining boundary

The audit now covers the main discovered production paths and the major legacy recommendation modules. It is sufficient to start designing domain contracts, but it is not a claim that every call site in the legacy repository has been exhaustively enumerated: GitHub's code-search connector did not return indexed matches for the function-name queries, so the route map is based on direct inspection of the highest-signal files and repository tree.

Before implementation of a ranking engine, still require:
- full candidate retrieval recall and provider pagination audit;
- a reproducible benchmark that runs real V2 and V3 code, not proxies;
- a clear user-event schema and outcome attribution design;
- canonical identity contract and regression tests;
- a baseline run from an executable environment.

No UI code or remastered application source has been changed in this audit.
