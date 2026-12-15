# Separate explicit-intent retrieval channel checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/separate-explicit-retrieval-channel`  
**Base:** `2879df01cdf90f65f773fe98227750e5e2ab3f74`  
**Scope:** Backend retrieval and audit attribution only. No UI changes.

## Problem

When a request supplied both a user preference profile and explicit feature targets, retrieval passed the explicit targets into `searchByPreferenceProfile`. The separate `explicit-feature-target` channel was only used when no preference profile existed. As a result, explicit current-session intent was attributed to the preference-profile channel and did not receive its own channel quota or pre-/post-quota audit set.

## Change

- Keep stable/recent/session/taste-cluster evidence in the `preference-profile` channel.
- Stop passing request feature targets into that channel from the multi-channel orchestrator.
- Run `explicit-feature-target` independently whenever the request has positive feature targets and the channel quota is enabled, whether or not a preference snapshot exists.
- Preserve normal candidate deduplication: an item discovered by both channels is still one candidate with separate contributions.
- Add a regression test proving a romance preference profile and explicit action intent produce separately attributable channel candidate sets.
- Document the channel distinction in `docs/RETRIEVAL_CHANNEL_AUDIT.md`.

## Boundaries

- No ranking weights or score blending changed.
- No UI, provider, persistence, user data or paid inference changes.
- This corrects retrieval attribution and quota isolation; it does not claim improved relevance until the frozen human-labelled benchmark is run.

## Validation

PR library CI passed 307 tests across 41 suites, 0 failures. Quality CI also passed all 307 tests, then failed at the same known pre-existing untouched UI type error in `app/anime/[id]/page.tsx:83` (`ArtworkResolution` incompatible with the approved-artwork shape). No UI files were changed.
