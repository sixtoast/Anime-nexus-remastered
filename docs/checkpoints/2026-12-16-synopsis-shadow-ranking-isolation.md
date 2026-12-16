# Synopsis shadow ranking-isolation checkpoint

Date: 2026-12-16
Repository: `sixtoast/Anime-nexus-remustered`
Merged synopsis implementation: PR #151, commit `af1e1d6fe4186b1cf9be32d227c30d51491e87bd`

## Main-branch validation

- Offline benchmark run: [49828442056](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49828442056) — passed.
- Library tests: [49828441928](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49828441928) — passed.
- Quality checks: [49828442132](https://github.com/sixtoast/Anime-nexus-remustered/actions/runs/49828442132) — passed.

Private diagnostic artifact: `17015760453`.
Shareable benchmark artifact: `17014651437`.

## Regression comparison

Compared the main-branch run after synopsis shadow evidence was attached to benchmark ItemProfiles (49828442056) with the immediately preceding schema-v2 baseline (49827428298):

- Both runs scored 271 eligible candidates.
- All 271 candidate IDs and their raw relevance order were identical.
- Every relevance score was exactly identical.
- The list-optimised selected 20 candidate IDs and their order were identical.
- Top-30 evidence coverage remains approximately 8.3%–20.3%.

The catalogue snapshot IDs differ because the exporter captures a fresh AniList snapshot each run. The exact score/order comparison is still valid as a regression check here because the two snapshots produced the same candidate set, candidate profiles and scores; it does not prove that synopsis rules improve relevance.

## Interpretation

This confirms that adding `synopsis-rule` observations to benchmark ItemProfiles does not alter retrieval, preference matching, relevance scoring or list optimisation under the current source policies. The synopsis evidence remains shadow-only.

The remaining low coverage problem has not been solved yet. The next step is to inspect the private top/bottom 30 synopsis evidence spans and coverage counts, then compare a small adjudicated feature-label sample. Do not tune scorer weights or activate synopsis evidence in production based on phrase hits alone.

## Private diagnostic report v2

PR #152 adds a separate `synopsisShadowAudit` section to the private report and includes matched safe evidence spans on the raw top/bottom 30 and selected 20. The report remains private and is not included in blinded reviewer packets. It does not change scoring inputs.
