# Released-media eligibility checkpoint

Date: 2026-12-16
Branch: `fix/released-media-eligibility`
Pull request: #140

## Problem

The AniList benchmark snapshot already captured `Media.status`, but both benchmark and production eligibility adapters discarded it. Consequently, the hard-eligibility engine could not reliably exclude titles that had not begun releasing.

## Implementation

- Added the optional `releasedOnly` hard constraint to recommendation requests.
- Added typed AniList release-status evidence to candidate eligibility facts.
- Preserved status and source provenance in benchmark and production adapters.
- Added release status to eligibility metadata validation and field-specific freshness policy.
- When `releasedOnly` is true:
  - `FINISHED`, `RELEASING`, and `HIATUS` pass.
  - `NOT_YET_RELEASED` and `CANCELLED` are excluded.
  - Missing or unsupported status becomes `needs-evidence`, never an eligible match.
- Enabled `releasedOnly` for the fantasy-progression benchmark query.
- Added tests for the eligibility gate and status mapping.

## Important boundaries

- This is a hard filter before scoring, not a ranking penalty.
- It is query-scoped; it does not globally exclude titles from every recommendation request.
- `CANCELLED` is excluded by this policy; this is an explicit product eligibility choice, not a claim that status proves streaming availability.
- Production streaming availability remains a separate fact and is not proven by release status.

## Validation

- PR #140 passed Domain and library tests: 464 tests, 0 failures.
- PR #140 passed Quality checks, including application type-check and production build.
- PR #140 was squash-merged into `main` as `5236374490d6acabeb4d66f91b66bed017d38ae8`.
