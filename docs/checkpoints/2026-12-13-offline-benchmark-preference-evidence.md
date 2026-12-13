# Offline benchmark preference evidence checkpoint — 2026-12-13

## Scope

Allow benchmark query fixtures to exercise the preference-profile retrieval channel using synthetic, reproducible evidence.

## Changes

- Offline query fixtures may supply preferenceEvidence events with either benchmark item IDs or AniList itemProviderIds.
- Provider IDs resolve only against the frozen snapshot.
- The runner builds UserPreferenceProfile and AggregatedPreferenceProfile using the existing deterministic builders.
- Evidence must reference an item in the snapshot, have a valid timestamp no later than request.requestedAt, and use a unique sourceEventId.
- Synthetic preferenceEvidence cannot be mixed with prebuilt preferences/aggregates.
- Existing prebuilt profile + aggregate inputs remain supported as an advanced option.
- No live user preference data is read or written.

## Validation

Pending CI.
