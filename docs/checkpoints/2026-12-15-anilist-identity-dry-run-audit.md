# AniList production identity dry-run audit — 2026-12-15

## Scope

Offline, read-only audit of a frozen AniList benchmark catalogue snapshot. No UI, database writes, canonical ID generation, application route or recommendation scoring changes.

## Implementation

- `lib/anime-identity-audit.ts` validates a frozen snapshot and audits provider identifiers.
- `scripts/audit-anime-identity-snapshot.ts` provides the CLI:
  `npm run identity:audit:dry-run -- --input=data/benchmarks/catalogue-snapshots/<snapshot>.json`
- Output is immutable JSON under `data/identity-audits/` by default and ignored by Git.
- `lib/anime-identity-audit.test.ts` covers candidate mappings, duplicate MAL IDs, provider-only records, invalid MAL IDs, dry-run safety and timestamp validation.

## Classification

1. **Candidate cross-provider mapping:** AniList ID has one valid, unique MAL ID. The audit preserves the exact AniList `idMal` cross-reference as authoritative evidence.
2. **Provider-only:** AniList ID has no MAL ID. It remains a separate provider-only candidate; no canonical ID is minted.
3. **Conflict:** MAL ID is invalid or is claimed by multiple AniList records. Every record in a duplicate group is excluded from proposals and included in the conflict packet.

The same-provider collision guard in the domain resolver independently rejects connected components containing multiple IDs from one provider namespace.

## Explicit safety guarantees

- `databaseWrites = 0`.
- `canonicalIdsMinted = 0`.
- `benchmarkEntityIdsUsed = false`.
- Benchmark-only `benchmarkEntityId` values are never copied into the audit proposal or production identity.
- No attempt is made to choose a winner for duplicate MAL IDs.
- The audit does not mutate the source snapshot and does not overwrite earlier audit output.

## Limitations

- This audit analyses one frozen AniList snapshot, not the entire AniList catalogue.
- It does not compare existing Neon assignments. That requires a separate read-only reconciliation phase.
- It does not write proposals into the identity repository.
- A successful audit is not permission to bulk-commit mappings; conflicts still require review.

## Next

Run the offline benchmark export workflow to produce a fresh immutable catalogue snapshot, then run the audit CLI against that exact file. Review conflict packets and mapping coverage. After that, add a read-only reconciliation against existing repository assignments before designing any explicit, reviewed commit batch.
