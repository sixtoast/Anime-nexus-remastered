# AniList description snapshot verification

Date: 2026-12-16
Repository: `sixtoast/Anime-nexus-remustered`
Merged prerequisite: PR #150, commit `1d1fd456bebad40aefd0bd19a9981db817491a98`

## Workflow verification

- Offline benchmark: [49827428298](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49827428298) — passed.
- Library tests: [49827428287](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49827428287) — passed.
- Quality checks: [49827428246](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49827428246) — passed.

## Frozen snapshot

- Schema: v2.
- Snapshot ID: `anilist-2026-12-16-b39d7d137c3b463f`.
- Items: 1,301.
- Non-empty descriptions: 1,242 / 1,301 (95.5%).
- Total UTF-8 description payload: 663,484 bytes.
- Missing/empty descriptions remain unknown; no inference is made for those records.
- Export completed successfully under the current AniList rate limit. The exporter retained its 2.1-second request pacing; no additional requests were added to fetch descriptions because the field is part of the existing GraphQL selection.

Artifacts:
- Shareable benchmark/reviewer artifact: `17015405942`.
- Private diagnostic artifact: `17014071541`.

## Regression check: recommender output unchanged

Compared the new schema-v2 private diagnostic with the previous v5 diagnostic:

- Both scored 271 candidates.
- Candidate order was identical across all 271 ranked candidates.
- Every relevance score was exactly identical.
- The list-optimised selected 20 IDs and their order were identical.
- The feature map remains `anilist-benchmark-feature-map-v5`.
- The scorer remains `fantasy-progression-diagnostic-v1`, experimental and not calibrated.

The catalogue snapshots differ because v2 now includes descriptions and a new query fingerprint. Despite that snapshot change, the description field is not copied into ItemProfile facts/features at this stage, and the benchmark output remained byte-for-byte equivalent for ranked candidate IDs/scores and selected IDs/order.

## Boundary

This confirms that the snapshot-only data capture change did not alter recommendation retrieval, eligibility, scoring, ranking, list optimisation or reviewer packet construction. The deterministic synopsis extractor in PR #151 is a separate shadow layer; its `synopsis-rule` evidence is excluded from preference matching and the default local retrieval index. No production ranking change is authorised by this checkpoint.
