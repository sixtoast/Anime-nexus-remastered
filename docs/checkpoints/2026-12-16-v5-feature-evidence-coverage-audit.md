# v5 feature-evidence coverage audit

Date: 2026-12-16
Repository: `sixtoast/Anime-nexus-remustered`
Related benchmark: `for-you-fantasy-progression`
Snapshot: `anilist-2026-12-16-67056c3e371354a2`
Candidate set: 271 eligible/scored candidates from 300 retrieved.
Feature map: `anilist-benchmark-feature-map-v5`

## Why this audit was performed

The v5 top 30 only had 8.3%–20.3% overall evidence coverage. Before changing scoring or adding tag synonyms, inspect the actual AniList tag vocabulary available in the frozen candidate set. This prevents inventing mappings for tags that do not occur and prevents broad labels being treated as proof of narrative mechanics.

## Direct tag coverage in the 271 eligible candidates

Counts below are the number of candidates containing each exact safe AniList tag. They are not counts of titles that truly possess the narrative feature; they measure only the presence of the provider tag.

| Target dimension | Exact tag | Candidates | Interpretation |
|---|---|---:|---|
| Party dynamics | Adventuring Party | 0 | No direct tag coverage |
| Party dynamics | Teamwork | 0 | No direct tag coverage |
| Party dynamics | Guild | 0 | No direct tag coverage |
| Party dynamics | Adventurer | 0 | No direct tag coverage |
| Skill progression | Training | 0 | No direct tag coverage |
| Skill progression | Leveling | 0 | No direct tag coverage |
| Skill progression | Cultivation | 30 | Useful but domain-specific proxy; not equivalent to all skill progression |
| Skill progression | Martial Arts | 27 | Ability/theme evidence, not proof of growth over time |
| Skill progression | Swordplay | 67 | Combat-style evidence, not proof of skill progression |
| Character growth | Coming of Age | 93 | Broad developmental proxy; not all forms of character growth |
| Character growth | Character Development | 0 | No direct tag coverage |
| Humour prominence | Slapstick | 56 | Direct comedy-style signal |
| Humour prominence | Surreal Comedy | 41 | Direct comedy-style signal |
| Humour prominence | Satire | 17 | Direct comedy-style signal |
| Humour prominence | Parody | 35 | Direct comedy-style signal |
| Adventure structure | Quest | 0 | No direct tag coverage |
| Adventure structure | Journey | 0 | No direct tag coverage |
| Adventure structure | Exploration | 0 | No direct tag coverage |
| Adventure structure | Treasure Hunting | 0 | No direct tag coverage |
| Adventure structure | Expedition | 0 | No direct tag coverage |
| Adventure structure | Dungeon | 11 | Useful but narrow structural signal |
| Adventure structure | Travel | 42 | Intentionally not mapped to adventure structure; travel alone is not quest/adventure structure |

The corresponding broad snapshot check across all 1,301 frozen items also found zero occurrences of Adventuring Party, Teamwork, Training, Leveling, Character Development, Gag Humor, Quest, Journey, Exploration, Treasure Hunting and Expedition. The absence is therefore not just an artefact of the final 271 ranked subset.

## Conclusions

1. The party-dynamics evidence gap is a provider-vocabulary limitation, not a missing list of obvious AniList synonyms. The snapshot has no direct party/teamwork/guild/adventurer tags. Do not map `Ensemble Cast` or `Found Family` to party dynamics: neither proves a coordinated adventuring group.
2. Skill progression has no direct Training or Leveling tags in this candidate set. `Cultivation` can remain a cautious, domain-specific proxy. `Martial Arts` and `Swordplay` describe content/style, not growth over time; do not map them to skill progression without stronger context.
3. `Coming of Age` provides some character-development coverage, but it is a broad trope and cannot stand for all capability, tactical or emotional growth.
4. Humour-prominence has better direct tag coverage through Slapstick, Surreal Comedy, Satire and Parody. Do not assume every Comedy genre title has humour as a prominent feature.
5. Adventure structure is poorly represented. `Dungeon` is the only one of the audited exact tags with meaningful direct coverage; `Travel` is too broad and remains excluded.
6. The weak evidence is visible in the source data. Changing scorer weights cannot solve a missing-evidence problem.

## Next engineering step: synopsis shadow evidence, not live ranking

AniList's public Media schema exposes `description`, defined as a short description of the media's story and characters. The current benchmark snapshot query does not request it, and `AniListBenchmarkItem` has no description field. The current profile builder therefore cannot emit synopsis-based evidence.

Proposed implementation, kept separate from production ranking:

1. Add the raw AniList description to the versioned frozen snapshot and its fingerprint. Keep it as an observed fact with source, capture time and a stable source reference. Preserve the raw source text; derive a separately sanitised text view for rules.
2. Implement deterministic, conservative phrase rules for a small number of target features: party coordination, quest/adventure structure, training/level/skill progression, character growth and humour prominence.
3. Emit only `synopsis-rule` evidence with the matched evidence span, rule version, confidence and coverage. Handle negation, conditional language, quoted text, spoiler markup and empty/short descriptions conservatively. No rule hit means unknown, never a negative.
4. Keep `synopsis-rule` excluded from preference matching and the local retrieval index initially, consistent with `docs/FEATURE_EVIDENCE_SUMMARY.md` and `lib/preference-matching.ts`. Build a private shadow report to compare rule hits against the top/bottom 30 and later human annotations. Do not let these features affect ranking yet.
5. Add tests for positive, negative, ambiguous, negated, spoiler-marked, multilingual/HTML and missing-description cases. Add a regression test proving the current scorer output is unchanged when shadow synopsis evidence is added.
6. Only consider allowing a synopsis rule into ranking after precision/recall is measured on independently adjudicated feature labels. Keep feature-level confidence separate from the probability of user satisfaction.

The exporter currently paces requests at 2.1 seconds. AniList's official rate-limit documentation currently warns of a temporary degraded limit of 30 requests/minute (normal documented limit 90/minute). Adding `description` to the existing GraphQL selection should not require extra requests, but response-size growth and export duration must still be measured.

## Documentation and implementation boundaries

This audit follows:
- `docs/RECOMMENDATION_ENGINE_SPEC.md`: evidence before inference; unknown remains unknown; synopsis phrase rules are weak evidence.
- `docs/FEATURE_EVIDENCE_SUMMARY.md`: synopsis-rule and derived-rule evidence abstain from preference matching.
- `docs/RECOMMENDATION_DIAGNOSTIC_BASELINE_PLAN.md`: no broad tag inference, no scorer tuning before human-labelled evaluation.
- `docs/OFFLINE_RECOMMENDATION_BENCHMARK.md`: frozen snapshots, private diagnostics and blinded reviewer separation.
- `docs/RECOMMENDATION_BENCHMARK_ANNOTATION_PROTOCOL.md`: human labels remain separate from retrieval evidence.

No code, scorer, taxonomy or production behaviour is changed by this checkpoint.
