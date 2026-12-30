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
- Opened draft PR #162 to trigger pull-request validation without merging the branch.

## Cost and dependency notes

- No paid CI service or paid runner was enabled.
- GitHub-hosted Actions usage remains subject to the account's existing plan limits; this change does not enable billing or increase any limits.
- The repository does not commit a package lockfile on this branch, so the workflow uses `npm install --no-audit --no-fund`, not `npm ci`. Reproducible dependency locking remains a separate decision and must account for the existing uncommitted user changes previously identified in the Codespaces workspace.

## Verification

- GitHub repository read-back confirmed the updated workflow and deletion commits.
- GitHub Actions run #640 (push) completed successfully.
- GitHub Actions run #641 (pull request #162) completed successfully.
- Both runs completed every step successfully: Python artwork-analysis tests, dependency installation, domain/visual tests, TypeScript type-check and Next.js production build.
- Vercel preview check completed successfully.
- CircleCI still posts a failing `CircleCI Pipeline` status saying no configuration was found. This is an obsolete integration status after removing CircleCI config; the CircleCI GitHub App/project integration has not been disabled. GitHub Actions is the active CI workflow. Branch-protection settings could not be inspected because the GitHub integration returned 403 for the protection endpoint.
- No merge, deployment configuration change, or production recommendation scoring change was made.

## Next steps

1. Keep GitHub Actions as the sole primary CI gate; do not restore CircleCI.
2. Check whether the obsolete CircleCI status is configured as a required branch-protection check before merging; the connected integration could not read that setting.
3. Obtain two independent human reviews before interpreting the 24-case diagnostic packet.
4. Keep PR #162 in draft and unmerged until the evidence review is complete and merge is explicitly approved.
