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
- AniList `CANCELLED` is treated as cancelled before release; a future provider-specific status policy may need to revisit this if source semantics change.
- Production streaming availability remains a separate fact and is not proven by release status.

## Validation status

Pending GitHub Actions for PR #140. Do not merge until both quality and library/domain tests pass.
