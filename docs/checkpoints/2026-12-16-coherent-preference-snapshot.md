# Coherent consented preference snapshot — 2026-12-16

## Objective

Provide one atomic, revision-verified preference context for the recommendation pipeline. The current feedback service exposes `preferenceEvidence()` and `buildProfile()` separately, while the matcher also requires `AggregatedPreferenceProfile`. Callers can accidentally project these from different ledger revisions or apply different aggregation policies.

## Planned implementation

1. Add a typed `buildPreferenceSnapshot` method to `RecommendationFeedbackService`.
2. Read one ledger snapshot, require active recommendation-learning consent, and project preference evidence once.
3. Build both `UserPreferenceProfile` (including clusters and coverage) and `AggregatedPreferenceProfile` from the exact same evidence array, `asOf` timestamp and aggregation policy.
4. Return the verified ledger revision and `asOf` alongside both projections.
5. Re-read the ledger after projection. If the revision changed, retry from a fresh snapshot (bounded to three attempts); if consent is withdrawn, return null; if writes continue, fail closed with null.
6. Reuse the existing deterministic projection functions; do not add a second event source, inferred signals, ranking weights or AI.
7. Test shared evidence/policy consistency, no-consent behaviour, withdrawal during projection, concurrent append retry and sustained-write abstention.
8. Update recommendation architecture docs and this checkpoint with exact CI outcomes.

## Safety boundaries

- Backend/domain only; no UI or route changes.
- No DB migrations, Neon writes, catalogue activation, ingestion scheduling or paid APIs.
- No scorer/weight calibration and no benchmark-label changes.
- Consent is checked both before and after projection. A snapshot is never returned if its source ledger revision cannot be verified.
- Keep the method deterministic for a fixed ledger revision, item-profile snapshot, `asOf` and policy.

## Acceptance criteria

- The profile and aggregate always derive from the same exact evidence list.
- Both use the same aggregation policy and `asOf`.
- Returned revision is verified after computation.
- Consent withdrawal returns null, including during computation.
- Concurrent ledger mutation retries; repeated mutation returns null.
- Existing feedback/profile tests and full library suite pass.


## Implementation on feature branch

- Added `ConsentedPreferenceSnapshot` and `RecommendationFeedbackService.buildPreferenceSnapshot()`.
- The method reads one ledger snapshot, checks active learning consent, projects evidence once, and builds both `UserPreferenceProfile` and `AggregatedPreferenceProfile` from the same exact evidence array and `asOf`.
- Both projections receive the same optional aggregation policy; the profile's cluster policy remains separately injectable.
- It returns the verified `snapshotRevision` and canonical `asOf`.
- It re-reads the ledger after projection. Concurrent mutation retries up to three snapshots; withdrawal returns null; sustained writes return null.
- Existing `buildProfile()` now delegates to this shared operation, avoiding two separate implementations.
- Added tests for evidence/policy coherence, no-consent abstention, withdrawal during projection, retry after concurrent append and sustained-write abstention.
- Updated `docs/RECOMMENDATION_ENGINE_SPEC.md` with the caller contract.

## Validation

Pending exact-head CI. No merge or production operation has been performed.


## Final validation and merge

- PR #119 merged by squash into `main` as `795adca682145152be4c288738f647c9be50df2a`.
- Exact tested PR head: `d316ff548b85d15b64fae057aefbd95a49e515dd`.
- Domain/library workflow run `49661507845`: **416/416 passed**, 0 failed.
- Quality workflow run `49661507786`: artwork analysis and artwork layout selector passed; type-check failed only on the known unrelated UI baseline error at `app/anime/[id]/page.tsx:83` (`ArtworkResolution` narrowing). No new backend TypeScript errors were reported; application build skipped because the type-check failed.
- Feature branch `backend/coherent-preference-snapshot` reset to the merge commit with a force-with-lease update. Verify final comparison against main before next work.
- No UI, database migration/write, catalogue activation, ingestion scheduling or scoring-weight changes occurred.
