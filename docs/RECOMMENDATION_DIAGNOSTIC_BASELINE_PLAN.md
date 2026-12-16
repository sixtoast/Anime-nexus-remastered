# Recommendation diagnostic baseline — implementation plan

Status: engineering plan; no production ranking policy is introduced by this document.

## Why this exists

The offline reviewer pool is a recall-oriented union of retrieval channels, not a ranked recommendation list. The offline CLI remains retrieval-only by default; its opt-in diagnostic mode runs only the fantasy-progression query with explicitly injected experimental policies. The unified recommendation service still has no default calibrated scorer.

This plan creates a reproducible, explicitly experimental ranking path so the team can inspect what a deterministic baseline would rank highly and poorly. It must never be described as the existing production recommender's output.

## Scope and non-goals

In scope:
- A private offline diagnostic report for the frozen fantasy-progression query.
- A versioned experimental scoring adapter with deterministic behaviour.
- Separate raw relevance ranking and post-list-optimisation output.
- Per-candidate score contributions, evidence provenance, unknown-feature counts, eligibility outcomes and retrieval-channel provenance.
- A compact inspection set: top 30 and bottom 30 of eligible scored candidates, plus diagnostics for excluded and unresolved candidates.
- Tests proving deterministic ordering, hard-constraint isolation, missing-evidence handling, and privacy boundaries.

Out of scope:
- Production ranking changes or automatic weight tuning.
- Treating AniList genre labels as proof of narrative structure or character progression.
- Treating missing metadata as a negative match or a neutral match.
- Changing the blinded reviewer pool or adding private scores/provenance to reviewer packets.
- Paid model inference or external AI ranking.

## Semantic model gap

The current feature vocabulary does not independently represent several parts of the query. Existing fantasy-to-world-building and adventure-to-wonder mappings conflate different concepts.

Before scoring, add new, separately versioned feature keys for:
- fantasy setting;
- adventure/quest journey structure;
- character growth (with distinct growth modes where evidence permits: capability/power, skill/tactical, emotional);
- party/adventuring-group dynamics;
- humour prominence;
- grimness prominence.

Do not infer these from generic fantasy, adventure, comedy, or ensemble-cast labels alone. Provider tags can be weak signals only when semantically direct; synopsis rules must retain matched spans and rule versions. Structured metadata and human annotation are stronger sources when directly applicable. If evidence is absent, the feature remains unknown.

Taxonomy changes must be additive and versioned. Do not silently change the meaning of existing keys.

## Baseline scorer contract

Create an offline-diagnostic-only policy module with an immutable identifier such as fantasy-progression-diagnostic-v1.

The scorer must:
1. Consume RecommendationRankingEvidence, which preserves direction-adjusted fit, raw observed candidate feature value, confidence, coverage and source references from the ItemProfile.
2. Return a bounded 0..1 score and a structured contribution breakdown from the same calculation.
3. Score only candidates that passed the existing eligibility gate. Eligibility remains a hard filter, never a soft ranking penalty.
4. Preserve unknown values. Missing evidence contributes neither a positive nor a negative value; report coverage separately so sparse profiles cannot appear confidently excellent.
5. Apply explicit query intent separately from durable preference matching. For this query, explicit intent takes priority over generic taste similarity.
6. Avoid double-counting correlated features and duplicate evidence sources.
7. Use stable tie-breaking by canonical candidate ID.
8. Be labelled experimental in code, reports and documentation. No production import or default wiring.

Weights are provisional engineering hypotheses, not calibrated truth. They must be recorded in the policy file, justified against the query, and challenged by the top/bottom audit. Do not optimise weights against the same small reviewed sample and then report that sample as independent validation.

## Experimental scorer implemented\n\n`lib/fantasy-progression-diagnostic-scorer.ts` implements `fantasy-progression-diagnostic-v1`. It groups the seven explicit features into six semantic groups; character growth and skill progression share one group so they cannot count as two independent votes. Each group's fit is confidence/coverage weighted. Group fit is averaged equally, then shrunk towards a neutral 0.5 prior by mean evidence coverage. Unknown features do not enter fit and reduce coverage. The scorer consumes only the explicit-intent evidence already assembled for the request; it does not blend durable taste horizons, infer missing features, or apply eligibility penalties. It is not calibrated and must remain an offline diagnostic adapter.\n\n## Diagnostic runner/report

Add an offline diagnostic entry point that reuses the frozen snapshot and existing benchmark query preparation. It must not make network requests.

For the target query, invoke the offline CLI with `--diagnostic fantasy-progression`. The CLI runs the ordinary retrieval-only benchmark unchanged, then repeats only the target query with the experimental policies and verifies both retrieval candidate records are identical. Persist a separate private output under the git-ignored `data/benchmarks/diagnostic-results/<benchmark>/<query>/private/` directory with restrictive directory/file permissions and exclusive creation. Include:
- benchmark ID, snapshot ID, query ID/as-of date, scorer version and taxonomy version;
- candidate ID/title and release status;
- raw relevance rank and score;
- structured per-feature contribution, raw observed value, direction-adjusted fit, confidence, coverage and source references;
- missing/unknown feature list;
- retrieval channel attribution and retrieval admission order;
- eligibility pass/fail/unknown and exclusion reason;
- explanation generated from the same evidence;
- top 30 and bottom 30 raw-relevance candidates;
- post-optimisation list as a separate section, never conflated with raw rank;
- aggregate coverage and eligibility counts.

Do not copy any private diagnostic fields into reviewer-pool.json, annotation templates, or the public run manifest.

## Review and validation

1. Inspect top 30 and bottom 30 for semantic failures, metadata failures and score pathologies.
2. Inspect a small stratified sample from the middle and unknown-evidence candidates to detect blind spots.
3. Confirm hard constraints are applied before scoring. When `releasedOnly` is true, allow `FINISHED`, `RELEASING` and `HIATUS`; exclude `NOT_YET_RELEASED` and `CANCELLED`; treat missing or unsupported status as unresolved and fail closed. The AniList status must survive eligibility metadata mapping and freshness validation.
4. Compare raw relevance ordering with list-optimised ordering; diversity must not conceal weak relevance.
5. After the feature map and scorer are stable, collect independent human ratings on a focused sample. Assistant-generated judgements are not independent human labels.
6. Evaluate on held-out titles/queries before considering production use.

## Checkpoints and merge policy

- This plan is the first checkpoint on feat/recommendation-diagnostic-baseline.
- Each implementation stage gets a focused commit and tests.
- Keep the branch short-lived. Merge after the scorer, tests and report schema are reviewed; do not accumulate unrelated changes.
- If implementation reveals a larger taxonomy migration, split it into a separate, explicitly dependent branch and merge it before integrating the scorer.

## First end-to-end diagnostic findings (2026-12-16)

The first private run used snapshot `anilist-2026-12-16-b41728a33c54054d`, feature map v2 and query `for-you-fantasy-progression`.

- 300 candidates retrieved; 42 `NOT_YET_RELEASED` candidates excluded by the hard gate; 258 eligible candidates scored; 20 list selections returned.
- Retrieval had 47 duplicate channel contributions. The explicit-feature and lexical channels were source-truncated, so this remains a bounded recall pool rather than exhaustive catalogue coverage.
- The top ranking over-relied on generic AniList genres: `Fantasy`, `Adventure` and `Comedy` were being used as positive evidence for fantasy setting, adventure structure and humour prominence. A generic `Ensemble Cast` tag was also mapped to party dynamics.
- A known dark-toned title, Dorohedoro, reached the top 15 while its grimness feature was unknown, even though the snapshot contained `Dystopian`, `Body Horror` and `Gore` tags that were not mapped to the feature.
- The list optimiser's initial diagnostic policy also selected low-relevance, unrelated items because its relevance floor was zero and its diversity penalty was relatively high. Keep this as a separate list-policy issue; do not mix it into the taxonomy correction.

### Feature-map v3 correction

- Remove generic `Fantasy` and `Adventure` genres as direct evidence for `fantasy-setting` and `adventure-structure`.
- Keep the generic `Comedy` genre only as broad `humour`; it no longer proves `humour-prominence`.
- Keep `Ensemble Cast` as `ensemble-focus`, not direct party dynamics.
- Use semantically direct tags for fantasy setting, journey/quest structure, prominent humour, party dynamics, progression and grimness.
- Map `Dystopian`, `Body Horror`, `Gore`, cosmic/eco-horror, `Grimdark` and `Dark Fantasy` to grimness evidence so avoid-intent can work when provider metadata supports it.
- Bump the map version to `anilist-benchmark-feature-map-v3`.

Re-run the benchmark after this change and compare snapshot IDs. If the snapshot ID differs, treat score changes as potentially confounded by catalogue changes rather than claiming a same-snapshot comparison.

## Current baseline facts

- The 1,073-item reviewer pool is the deduplicated union of pre-quota channel candidates and controls, not a ranking.
- The retrieval run retains 300 candidates after quotas.
- The offline CLI remains retrieval-only by default; `--diagnostic fantasy-progression` opts into the private experimental ranking report.
- The service supports injected scorer/list/explanation policies; no default calibrated scorer exists.
- The ranking-evidence builder deliberately does not score or rank.
