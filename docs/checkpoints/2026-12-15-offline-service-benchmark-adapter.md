# Offline recommendation service benchmark adapter checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/offline-service-benchmark-adapter`  
**Base:** `aff55d6919adfeafa15196e8c8a5d8c0268a6999`  
**Scope:** Backend benchmark replay only. No UI changes.

## Why this step

The existing offline benchmark freezes catalogue data and evaluates retrieval recall, while the new unified service composes eligibility, matching, ranking evidence, injected scoring, list optimisation and explanations. A programmatic adapter is needed to replay the same frozen query fixtures through that full pipeline without leaking ranked results into blinded reviewer packets.

## Changes

- Extend the offline benchmark API with an optional programmatic recommendation-service policy bundle.
- Reuse the frozen benchmark ItemProfiles, LocalAnimeIndex, canonical benchmark IDs, resolved request anchors and preference evidence.
- Generate eligibility metadata through the existing AniList adapter; audio languages, dub and availability remain unknown because the snapshot does not establish them.
- Require injected scoring, list and explanation policies. No default ranking weights or scorer are added.
- Store the service result separately from the blinded reviewer packet, preserving private score/rank/evidence data.
- Default missing preference context to explicit empty snapshots only for service contract compatibility; no positive preference evidence is fabricated.
- Test deterministic service replay, scorer injection, rank ordering, reviewer blindness and fail-closed unknown dub evidence.

## Deliberate boundaries

- The existing JSON CLI remains retrieval-only unless a programmatic caller injects the service policy bundle; function-valued policies are not serialised into run files.
- No ranking metrics or quality claims are computed without compiled human relevance labels.
- No calibration, production activation, UI changes, paid inference or external network calls.

## Validation

Library CI passed: 258 tests across 37 suites, 0 failures. The quality workflow's artwork-analysis and layout-selector checks passed. Application typecheck then failed only on the pre-existing, untouched UI mismatch at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` versus the approved-artwork shape); the build was skipped after that failure. No benchmark-adapter type errors remained on the final run.
