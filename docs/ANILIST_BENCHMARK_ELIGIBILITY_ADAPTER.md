# AniList benchmark eligibility adapter — 2026-12-13

## Scope

This adapter converts the existing frozen AniList benchmark snapshot into the source-attributed eligibility metadata contract. It is **benchmark-only**: its `bench-anilist-…` IDs are not production canonical IDs and must not be written to user profiles, feedback, or production identity tables.

## Facts admitted

Only fields directly returned by the frozen AniList media record are mapped:
- `Media.format` → format;
- `Media.episodes` → episode count;
- `Media.duration` → episode duration in minutes.

Each non-null field receives its own source field, AniList page URL, observation/retrieval timestamp and freshness state. Freshness is calculated against a caller-supplied `maximumAgeMs`; the adapter does not invent a universal TTL.

## Facts deliberately left unknown

- **Release year:** the current snapshot contains `seasonYear`, which is not guaranteed to be the exact premiere year. The adapter does not silently equate them.
- **Total runtime:** multiplying episode count by typical episode duration would be an estimate, not a verified total runtime.
- **Languages and dub status:** these fields are not present in the snapshot query.
- **Streaming availability:** AniList catalogue metadata is not a current, region-specific provider availability check.
- **Content-safety tags:** AniList tags/genres are descriptive catalogue metadata, not a guaranteed exhaustive safety index. They are not used to prove that an excluded content tag is absent.

Unsupported formats and invalid/non-positive episode or duration values remain unknown rather than being coerced.

## Validation

Tests verify field-level provenance, supported facts, deliberate unknowns, stale-snapshot handling and invalid freshness inputs. The adapter performs no network requests; it consumes a supplied immutable snapshot.

## References

- AniList Media object: https://docs.anilist.co/reference/object/media
- AniList MediaFormat enum: https://docs.anilist.co/reference/enum/mediaformat
- AniList Media query guide: https://docs.anilist.co/guide/graphql/queries/media
