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

The local lexical index gives title the strongest weight, synopsis the next weight, genres a lower weight and tags the lowest weight. This keeps title matching dominant while allowing intent terms such as genre/trope names to retrieve candidates.

## Feature mapping

The builder uses a versioned, explicit mapping table rather than treating arbitrary provider tags as model features.

- Genres map to broad positive feature observations at confidence 0.58–0.62 and coverage 0.35.
- Selected AniList trope tags map to narrower features at confidence 0.62–0.72 and coverage 0.38–0.42.
- Only explicitly mapped labels produce features.
- Spoiler-marked and adult tags are excluded from both features and lexical tag facts.
- Missing labels produce no negative evidence. Absence is unknown, not proof that a feature is absent.
- AniList tags are descriptive metadata, not a complete content-safety index. They are never written into a safety field.

Mappings are intentionally low-confidence and should be refined only after offline human-labelled benchmark results.

## Relationships

Known AniList relationship types are mapped to the domain's directed relationship vocabulary. Targets must resolve to another benchmark item in the same snapshot. Relationship evidence carries provider provenance and the snapshot capture timestamp.

## Validation

The builder validates the frozen snapshot first and validates every generated ItemProfile before returning. It performs no network calls and has no dependency on paid inference.
