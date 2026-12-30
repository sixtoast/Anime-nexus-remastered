# GitHub Actions primary CI migration

Date: 2026-12-30
Repository: `sixtoast/Anime-nexus-remastered`
Branch: `audit/synopsis-shadow-precision`

## Decision

GitHub Actions is now the primary CI system for this repository. CircleCI is no longer configured by this branch.

## Changes

- Updated `.github/workflows/quality.yml`:
  - Runs on every branch push, not only pushes to `main`.
  - Runs on pull requests targeting `main`.
  - Supports manual `workflow_dispatch`.
  - Uses least-privilege `contents: read` permissions.
  - Cancels superseded runs for the same workflow/ref.
  - Uses Node.js 22 and Python 3.12.
  - Runs artwork-analysis Python unit tests, `npm run test:visual`, `npm run typecheck`, and `npm run build`.
- Removed `.circleci/config.yml`.
- Removed `.github/workflows/library-tests.yml`, because it duplicated the domain/visual test command already run in the quality workflow.

## Cost and dependency notes

- No paid CI service or paid runner was enabled.
- GitHub-hosted Actions usage remains subject to the account's existing plan limits; this change does not enable billing or increase any limits.
- The repository does not commit a package lockfile on this branch, so the workflow uses `npm install --no-audit --no-fund`, not `npm ci`. Reproducible dependency locking remains a separate decision and must account for the existing uncommitted user changes previously identified in the Codespaces workspace.

## Verification

- GitHub repository read-back confirmed the updated workflow and deletion commits.
- The final checkpoint commit should trigger the new workflow because the workflow now listens to pushes on all branches.
- Do not claim the new workflow passed until its run and all jobs are completed successfully.
- No CircleCI workflow is intended to run after this migration.
- No branch merge, deployment configuration change, or production recommendation scoring change was made.

## Next steps

1. Inspect the GitHub Actions run for this branch and fix any demonstrated failures.
2. Keep Actions as the sole primary CI gate; do not restore CircleCI.
3. Continue synopsis-evidence validation only after CI is green.
4. Obtain two independent human reviews before interpreting the 24-case diagnostic packet.
5. Keep the branch unmerged until explicitly approved.
