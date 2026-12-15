# Eligibility metadata validation checkpoint — 2026-12-15

## Problem found

The source-attributed eligibility hydrator checked snapshot identity and basic provenance, but trusted non-null fact values without validating their field-specific shape. Malformed values such as a string in an audio-language array or malformed availability objects could reach the eligibility filter and cause runtime errors. It also allowed provenance timestamps later than the frozen catalogue record's capture time, provided they were earlier than the current evaluation time.

## Change in this checkpoint

- Validate every non-null eligibility fact against its declared domain shape before hydration.
- Validate anime formats, positive episode counts, positive finite runtime/duration, release years, language/content-tag arrays, boolean dub status and availability evidence.
- Validate provider and region-complete availability evidence consistently.
- Require observed/retrieved provenance timestamps to be canonical, not future-dated, and not later than the catalogue snapshot's capture timestamp.
- Preserve the existing rule: stale/unknown or unprovenanced facts are downgraded to unknown, never treated as a positive or negative match.
- Add adversarial tests for malformed language arrays, unknown formats, negative episode counts, post-snapshot provenance and malformed availability evidence.

## Scope

Backend only. No UI files, ranking weights, candidate retrieval behaviour, provider calls or paid services changed.

## Validation status

Tests are added but have not yet been run in this checkpoint. CI results will be recorded after the pull request workflow completes.
