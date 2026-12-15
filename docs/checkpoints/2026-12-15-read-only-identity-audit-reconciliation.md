# Read-only identity audit reconciliation — 2026-12-15

## Scope

Read-only comparison of an immutable AniList identity dry-run audit against the dedicated Neon identity repository. No writes, canonical ID generation, catalogue mutation, UI or recommendation scoring changes.

## Implementation

`lib/anime-identity-audit-reconciliation.ts`:
- Accepts only schema-v1 dry-run audit output with explicit zero-write/zero-ID-mint safety metadata.
- Collects and deduplicates provider identifiers from cross-provider proposals and provider-only records.
- Reads all assignments and the repository revision in one repository snapshot.
- Classifies cross-provider proposals as:
  - `unassigned`: neither provider identifier has a canonical assignment.
  - `attach-to-existing`: one identifier already has a canonical assignment and the other is missing.
  - `already-linked`: both identifiers already point to the same canonical ID.
  - `conflict`: the provider identifiers already point to different canonical IDs.
- Classifies provider-only AniList records as unassigned or already assigned, without trying to merge them with other providers.
- Reports repository revision and excluded catalogue-conflict count.
- Never calls `commitResolved`, never creates canonical IDs and never mutates audit output.

## Tests

`lib/anime-identity-audit-reconciliation.test.ts` covers:
- Unassigned candidate and provider-only classifications.
- Attaching a missing alias to an existing canonical entity.
- Already-linked aliases.
- Existing cross-provider canonical assignment conflicts.
- Existing provider-only assignments.
- Rejecting unsafe/non-dry-run audit metadata.

## CLI

`npm run identity:audit:reconcile -- --input=data/identity-audits/<audit>.json` performs the repository comparison using the dedicated `ANIME_NEXUS_DATABASE_URL` connection. It writes an immutable reconciliation report and closes its bounded connection pool. It never calls repository commit methods.

## Next

Merge after library tests. Once a fresh frozen catalogue snapshot exists, run the offline audit and this read-only reconciliation. Only then can a separate reviewed commit-batch design be considered. No automatic bulk write is authorised by these reports.
