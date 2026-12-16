# Fantasy progression diagnostic runner checkpoint

Date: 2026-12-16
Branch: `feat/fantasy-progression-diagnostic-runner`

## Objective

Turn the experimental fantasy-progression scorer into a reproducible private diagnostic report using the frozen AniList benchmark snapshot. Keep ranking evidence and scores out of blinded reviewer packets and public manifests.

## Design

- Preserve the default offline benchmark CLI behaviour.
- Add an explicit opt-in CLI flag:
  `npm run benchmark:run:offline -- --input <run-file.json> --diagnostic fantasy-progression`
- Run the ordinary retrieval-only benchmark unchanged.
- Run the experimental scorer separately for only `for-you-fantasy-progression`; reject the run unless its `releasedOnly` hard constraint is active.
- Compare the second run's retrieved candidate records with the ordinary benchmark retrieval and abort if they differ.
- Use explicit, versioned, diagnostic-only scoring, list optimisation, explanation and freshness policies.
- Generate a private JSON report under the git-ignored `data/benchmarks/diagnostic-results/<benchmark>/<query>/private/` directory with mode 0600.
- Do not add scores, ranks, candidate explanations or private provenance to reviewer packets or the public retrieval manifest.

## Report contents

- Raw relevance top 30 and bottom 30, with score breakdowns and evidence references.
- Full raw relevance score ordering for reproducibility.
- Explicit feature/group fit, raw observed candidate value, confidence, coverage, taxonomy version and unknown evidence.
- Hard eligibility outcomes: eligible, excluded and needs-evidence, including reason codes.
- Release-status counts and the released-only gate configuration.
- Candidate-level retrieval channel contributions, channel diagnostics and private pool provenance.
- Structured explanations.
- List-optimised selection shown separately from raw relevance rank.
- Clear experimental/not-calibrated warnings.

## Policy boundaries

- The scorer is query-specific and experimental, not a production-calibrated model.
- The list optimiser's values are also diagnostic-only; do not promote them to production defaults.
- Unknown feature evidence is not converted into positive or negative fit.
- Release status does not prove regional streaming availability.
- The report remains private; reviewers continue receiving the existing blind packet only.

## Baseline run

- Workflow run: `49812655399`
- Private diagnostic artifact: `17005944271`
- Snapshot: `anilist-2026-12-16-b41728a33c54054d`
- Feature map: `anilist-benchmark-feature-map-v2` (baseline before the v3 correction)
- Retrieved 300; excluded 42 not-yet-released; scored 258; list selected 20.
- The report exposed generic genre evidence and missing grimness-tag mappings. PR #144 corrected these and was merged into `main` as `d767e7c73e9da308f513af517b20c7473c3cc79a`.

## Validation

- PR #141 passed Domain and library tests and Quality checks, including application type-check and production build; merged as `51ce6104cb8ca69ebe318e0a2e786e527da80fdb`.
- PR #142 workflow automation passed Domain/library and Quality checks; merged as `96cb219dbf2203446cd5b0275899a7bf19d298a5`.
- PR #143 observed-value evidence and taxonomy version passed Domain/library and Quality checks; merged as `74c22f0ca8345c71e5aaaf35f467c6643840add1`.
- PR #144 semantic feature-map v3 passed Domain/library and Quality checks; merged as `d767e7c73e9da308f513af517b20c7473c3cc79a`.
- Vercel preview deployment was blocked by the free-tier daily deployment cap; no paid upgrade was attempted.
- Baseline private benchmark workflow run `49812655399` completed and uploaded separate private diagnostic and blinded reviewer-pool artifacts.

## Running the diagnostic

Use the prepared run file generated from the current query suite and frozen snapshot, then run:

`npm run benchmark:run:offline -- --input <run-file.json> --diagnostic fantasy-progression`

The private report is written under `data/benchmarks/diagnostic-results/` and is intentionally git-ignored.
