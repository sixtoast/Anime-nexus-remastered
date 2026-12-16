# Fantasy progression diagnostic: v4 audit and v5 taxonomy correction

Date: 2026-12-16

## v4 run

- Workflow run: `49816126520` (success)
- Private report artifact: `17009503491`
- Shareable blinded benchmark artifact: `17007977952`
- Snapshot: `anilist-2026-12-16-e0cea6b5e7f7efc3`
- Feature map: `anilist-benchmark-feature-map-v4`
- Retrieved: 300; eligible/scored: 271; excluded: 29; selected: 20.
- Exclusions: 26 unreleased, 3 format mismatches, 2 unknown formats.
- MUSIC format absent from eligible results; the format hard constraint is working.
- Scoring remains experimental and uncalibrated.

## v4 audit findings

The tone correction is directionally working: explicit grimness evidence now affects the avoid target, and explicit Iyashikei/Wholesome/Feel Good evidence supplies low-grimness observations. However, the top ranks still expose two semantic false positives:

1. `Found Family` was also mapped to `party-dynamics`. This conflates an emotional/social bond with a functioning adventuring party. Fruits Basket: 1st Season consequently received an almost-perfect party fit (0.99) from Found Family alone and ranked first despite having no adventure-structure or skill-progression evidence.
2. `Travel` was mapped to `adventure-structure`. A travel-focused trip is not necessarily a quest, expedition or adventure narrative. K-ON! Movie received a perfect adventure fit (1.0) from its Travel tag and ranked ninth despite being a music/slice-of-life film.

The same audit shows low evidence coverage across the top 30 (approximately 0.09–0.21). This is a ranking diagnostic, not a calibrated relevance estimate. Missing evidence remains unknown; it must not be fabricated into a negative observation.

## v5 correction

- Remove the `party-dynamics` mapping from `Found Family`; preserve the separate `found-family` feature.
- Remove `Travel` as direct evidence for `adventure-structure`.
- Retain semantically direct tags such as `Adventuring Party`, `Teamwork`, `Quest`, `Journey`, `Exploration`, `Treasure Hunting`, `Expedition` and `Dungeon`.
- Add regression tests proving Found Family and Travel do not create the target features, while Adventuring Party and Quest still do.
- Bump the feature map to `anilist-benchmark-feature-map-v5`.
- Keep the scorer formula unchanged for this iteration, so the next run isolates the effect of these mapping corrections.

## Required validation

1. Pass library tests and quality checks on the latest PR head.
2. Merge only after both checks pass and branch is current with main.
3. Rerun the offline diagnostic with a fresh catalogue snapshot.
4. Inspect whether Fruits Basket and K-ON! Movie lose the unsupported feature contributions and fall out of the top 30.
5. Recheck the full top 30, bottom 30 and selected 20. Compare across snapshots cautiously; do not claim score deltas are solely caused by taxonomy changes when catalogue snapshots differ.
6. If irrelevant titles remain near the top, next investigate group aggregation and evidence sufficiency separately rather than stacking more tag synonyms.
