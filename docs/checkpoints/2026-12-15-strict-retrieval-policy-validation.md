# Strict retrieval policy validation checkpoint

**Date:** 2026-12-15  
**Branch:** `backend/strict-retrieval-policy-validation`  
**Base:** `757946fcfbbc5de72ba48e34c121e1bd563700a0`  
**Scope:** Backend retrieval policy validation only. No UI changes.

## Problem

The retrieval policy type requires a quota for each channel, but runtime validation previously iterated only the supplied object entries. A partial configuration therefore passed validation. During retrieval, missing quota values evaluated as false in the `quota(channel) > 0` checks and silently disabled the corresponding channels. Unknown keys were also accepted without effect.

## Change

- Define the canonical set of five retrieval channels in one validation constant.
- Require `channelQuotas` to be a non-array object.
- Require the configured key set to match the five supported channels exactly.
- Validate every channel quota as an integer from 0 through 500.
- Preserve intentional zero quotas as the supported way to disable a channel.
- Preserve the existing global candidate maximum validation (1 through 5,000).
- Add regression tests for missing and unknown quota keys, while retaining the negative-quota test.
- Document the runtime policy contract in `docs/RETRIEVAL_CHANNEL_AUDIT.md`.

## Boundaries

- No ranking, scoring, quotas, or defaults changed.
- No UI, provider, persistence, or paid inference changes.
- This prevents silent misconfiguration; it does not claim relevance improvement.

## Validation

Pending pull-request CI.
