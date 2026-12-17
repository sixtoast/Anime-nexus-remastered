# CircleCI CI setup checkpoint

Date: 2026-12-17
Branch: `chore/circleci-ci`
Base: `main`

## Goal

Provide a zero-cost-first CI alternative for repository validation because GitHub Actions jobs are blocked by account billing/spending enforcement before runner allocation.

## Change

Added `.circleci/config.yml` with one validation job using CircleCI's Node 22 convenience image. The job checks out the repository, installs dependencies, then runs:

1. `npm run typecheck`
2. `npm run test:visual`
3. `npm run build`

The workflow is intentionally not restricted to a single branch so CircleCI's GitHub integration can validate pushes and pull requests according to the repository trigger configuration.

## Repository facts checked

- `package.json` declares Node `22.x`.
- The project defines `typecheck`, `test:visual`, and `build` scripts.
- `main` did not contain `.circleci/config.yml`.
- `main` did not contain a committed `package-lock.json` at the time of setup.

## Reproducibility note

Because there is no committed lockfile on `main`, this first pipeline uses `npm install --no-audit --no-fund`, not `npm ci`. Dependency versions are therefore not fully locked. Add and review a lockfile in a separate, deliberate change before switching this job to `npm ci`.

## Safety and cost

- No paid service, upgrade, billing setting, secret, or external credential was added.
- No existing feature branch or PR was modified.
- No claim is made that CircleCI has been connected or that this pipeline has run. CircleCI GitHub App authorisation and project setup still need to be completed in the CircleCI web app.

## Next verification

After the user authorises the repository in CircleCI and enables the project, confirm the first pipeline starts and inspect all three validation steps.
