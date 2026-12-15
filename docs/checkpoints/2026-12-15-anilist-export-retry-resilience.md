# AniList export retry resilience checkpoint — 2026-12-15

## Incident evidence

Offline benchmark workflow run 49518527464 failed at the catalogue export step. Its job log shows the exporter reached AniList, received HTTP 500 on every attempt, retried four total attempts with waits of 5, 10 and 20 seconds, then exited before creating a snapshot. Dependency installation and workflow input validation had succeeded. This was an upstream HTTP 500, not a local TypeScript or snapshot-validation failure.

## Changes

- Increase bounded request attempts from four to five.
- Keep exponential retry waits bounded (5, 10, 20, 40 seconds under the default path).
- Honour both Retry-After and X-RateLimit-Reset when supplied, with a 120-second maximum wait.
- Retry transient HTTP 408, 425, 429 and 5xx responses; continue to fail fast on other non-success HTTP responses.
- Include a bounded, whitespace-normalised response-body excerpt in HTTP failure diagnostics, making future provider/WAF/rate-limit failures diagnosable without dumping unbounded response content.
- Preserve the existing 2.1-second inter-request delay, approximately 28.6 requests/minute, below the current 30 requests/minute temporary AniList limit documented by AniList.

## Scope and safety

Exporter and checkpoint only. No UI, ranking weights, retrieval behaviour, identity rules, provider credentials or paid services changed. No alternate data source is substituted for AniList, and failed exports still fail closed rather than producing partial snapshots.

## Validation

CI results pending. The original failure log is retained in GitHub Actions run 49518527464.
