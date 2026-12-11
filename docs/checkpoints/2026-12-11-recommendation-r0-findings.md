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

