# AniList benchmark profile builder

## Purpose

Convert the frozen AniList benchmark snapshot into benchmark-only ItemProfiles so the existing local retrieval index can run reproducible offline experiments.

## Identity boundary

Every profile uses the snapshot's benchmark-only canonical ID. These IDs must not be copied into production profiles, watchlists, preference events or persistent user data. Relationship edges are resolved only against other items in the same frozen snapshot; unresolved/non-anime targets are skipped.

## Facts

The builder stores:
- joined preferred/English/romaji/native title variants as the title lexical field;
- genres and safe, non-spoiler tags as separate lexical fields;
- format, status, season, release year, episode count and episode duration as structured facts.

Popularity, favourites, average score and catalogue URLs are deliberately excluded from ItemProfile facts. Popularity baselines are selected separately from the frozen snapshot and never used as feature evidence.

Snapshot schema v2 also preserves AniList's raw `description` field. This is snapshot-only source data: the benchmark profile builder does not currently copy it into ItemProfile facts/features, and it does not affect lexical retrieval, ranking or explanations. The local lexical index can weight synopsis text when a profile supplies it, but this AniList benchmark path deliberately does not do so yet. The description is being captured to support a separately tested, audit-only synopsis evidence layer.

The local lexical index gives title the strongest weight, synopsis the next weight when present, genres a lower weight and tags the lowest weight. This keeps title matching dominant while allowing intent terms such as genre/trope names to retrieve candidates.

## Feature mapping

The builder uses a versioned, explicit mapping table rather than treating arbitrary provider tags as model features.

- Genres map to broad positive feature observations at confidence 0.58–0.62 and coverage 0.35.
- For mapped tags, AniList's relevance rank (0–100) becomes the scaled feature value; explicit pacing values are multiplied by that relevance factor. The mapping confidence remains separate.
- Lexical tag facts use the conservative rank floor of 18; lower-ranked tags may remain as weak feature evidence but are not indexed as lexical tag facts.
- Selected AniList trope tags map to narrower features at confidence 0.62–0.72 and coverage 0.38–0.42.
- Only explicitly mapped labels produce features.
- Spoiler-marked and adult tags are excluded from both features and lexical tag facts.
- Missing labels produce no negative evidence. Absence is unknown, not proof that a feature is absent.
- AniList tags are descriptive metadata, not a complete content-safety index. They are never written into a safety field.

Mappings are intentionally low-confidence and should be refined only after offline human-labelled benchmark results.

## Synopsis shadow evidence

The v2 snapshot description is parsed by a separate deterministic rule set and attached to benchmark ItemProfiles as `synopsis-rule` evidence. Initial rules cover only explicit phrases for party dynamics, quest/adventure structure, skill progression, character growth and humour prominence. Each observation records its exact matched evidence span, source reference, capture time, confidence, coverage and rule version.

This is a shadow-only audit layer:
- `synopsis-rule` remains excluded by `summariseCandidateFeatures` and the default local-index source allow-list.
- It does not affect candidate retrieval, preference matching, relevance scoring, list optimisation or explanations.
- No match remains unknown; absence is never negative evidence.
- Spoiler markup is removed before phrase matching.
- The rules are deterministic, English-only and deliberately narrow. They are not calibrated probabilities and must be measured against independent human feature annotations before any promotion.

## Relationships

Known AniList relationship types are mapped to the domain's directed relationship vocabulary. Targets must resolve to another benchmark item in the same snapshot. Relationship evidence carries provider provenance and the snapshot capture timestamp.

## Validation

The builder validates the frozen snapshot first and validates every generated ItemProfile before returning. It performs no network calls and has no dependency on paid inference.


## Current versioned mapping table

| Source label | Feature | Confidence | Coverage |
|---|---|---:|---:|
| Action | action-intensity | 0.62 | 0.35 |
| Comedy | humour | 0.62 | 0.35 |
| Romance | romance | 0.62 | 0.35 |
| Mystery | mystery-density | 0.62 | 0.35 |
| Fantasy / Sci-Fi | world-building | 0.60 | 0.35 |
| Horror | darkness | 0.60 | 0.35 |
| Thriller | tension | 0.60 | 0.35 |
| Adventure | wonder | 0.58 | 0.35 |
| Slice of Life | warmth | 0.58 | 0.35 |
| Found Family | found-family | 0.72 | 0.42 |
| Ensemble Cast | ensemble-focus | 0.70 | 0.42 |
| Rivalry | rivalry | 0.68 | 0.40 |
| Coming of Age / Character Study | character-focus | 0.68–0.72 | 0.42 |
| Psychological | cognitive-load | 0.66 | 0.40 |
| Survival | stakes | 0.68 | 0.40 |
| Political | political-complexity | 0.68 | 0.40 |
| Worldbuilding | world-building | 0.68 | 0.40 |
| Gag Humor / Parody | humour | 0.66–0.68 | 0.40 |
| Slow Life / Fast-Paced | pacing | 0.62 | 0.38 |
| Romantic Subtext | chemistry | 0.64 | 0.38 |
| Friends to Lovers | relationship-progression | 0.72 | 0.40 |
| Tragedy | melancholy | 0.68 | 0.40 |
| Iyashikei | warmth | 0.68 | 0.42 |
| Rehabilitation | hope | 0.62 | 0.38 |

This table is a deterministic seed mapping, not a claim that provider tags measure the full intensity of a feature. The values are deliberately conservative and must be evaluated against human relevance judgements before being promoted to production defaults.

AniList documents MediaTag.rank as the relevance ranking of a tag for the media, and separately exposes general-spoiler, media-spoiler and adult flags. The profile builder uses those fields only for relevance weighting and exclusion, not as a complete safety classification.

Mood mappings use explicit AniList tags rather than inferring emotional tone from plot descriptions. The selected tags are still partial signals; no tag is treated as a complete mood classification.
