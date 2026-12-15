# Reject same-provider anime identity collisions — 2026-12-15

## Scope

Domain identity safety fix. No UI, persistence schema, catalogue or recommendation scoring changes.

## Problem found before production backfill

The identity resolver traverses authoritative cross-provider evidence as an undirected graph. A component could contain two distinct IDs from the same provider namespace, for example two AniList IDs both claiming the same MAL ID. If neither identifier had a persisted canonical assignment yet, the previous resolver could treat the shared provider ID as a bridge and create one canonical identity for both records.

This is not safe: provider-native IDs are unique within their provider namespace. Conflicting records must remain unresolved for review rather than be merged.

## Repair

- Add explicit identity conflict reason `provider-identifier-collision`.
- Conflicted identity records now retain the mapping evidence that caused a provider namespace collision, separately from existing canonical-assignment conflicts.
- Resolver inspects every authoritative connected component and counts distinct IDs per provider.
- If one provider namespace contains more than one ID, the resolver returns a conflict even when there are no existing canonical assignments.
- No canonical ID is selected and no commit is attempted by the orchestration layer for this result.
- Existing multi-canonical-assignment conflict behaviour remains intact.

## Tests

- Same-provider duplicate IDs connected through one shared cross-reference are rejected without existing assignments.
- Collision reason and supporting evidence are retained.
- The domain conflict constructor rejects unsupported collision declarations.
- Existing canonical-assignment conflict and title-only evidence behaviour remain covered.

## Safety boundary

The resolver still does not infer mappings from title similarity. This fix makes the authoritative evidence graph fail closed when it violates provider namespace uniqueness. It does not attempt to determine which provider record is correct; that requires separate evidence/review.

## Next

Run the full library tests and application type-check. If the only quality failure remains the existing artwork type error, merge the domain safety fix. Then build the catalogue identity dry-run and conflict report using the frozen AniList snapshot, with duplicate MAL IDs excluded from automatic proposals.
