import {
  createProviderIdentifier,
  providerIdentifierKey,
  type CanonicalAnimeId,
  type ProviderIdentifier,
} from "./domain/anime-identity.ts";
import { resolveAnimeIdentity } from "./domain/anime-identity-resolver.ts";
import type { AnimeIdentityAudit } from "./anime-identity-audit.ts";
import type { AnimeIdentityRepository } from "./anime-identity-repository.ts";

export type AnimeIdentityReconciliationDecision =
  | {
      readonly kind: "cross-provider";
      readonly anilistId: number;
      readonly malId: number;
      readonly disposition: "unassigned" | "attach-to-existing" | "already-linked" | "conflict";
      readonly canonicalId?: CanonicalAnimeId;
      readonly assignedIdentifiers: readonly ProviderIdentifier[];
      readonly missingIdentifiers: readonly ProviderIdentifier[];
    }
  | {
      readonly kind: "provider-only";
      readonly anilistId: number;
      readonly disposition: "unassigned" | "already-assigned";
      readonly canonicalId?: CanonicalAnimeId;
    };

export interface AnimeIdentityAuditReconciliation {
  readonly schemaVersion: 1;
  readonly sourceAuditId: string;
  readonly repositoryRevision: number;
  readonly safety: {
    readonly databaseWrites: 0;
    readonly canonicalIdsMinted: 0;
  };
  readonly summary: {
    readonly crossProviderUnassigned: number;
    readonly crossProviderAttachToExisting: number;
    readonly crossProviderAlreadyLinked: number;
    readonly crossProviderConflicts: number;
    readonly providerOnlyUnassigned: number;
    readonly providerOnlyAlreadyAssigned: number;
    readonly catalogueConflictsExcluded: number;
  };
  readonly decisions: readonly AnimeIdentityReconciliationDecision[];
}

/**
 * Reconcile a dry-run catalogue audit against current repository assignments.
 * This is deliberately read-only: it neither creates IDs nor commits aliases.
 */
export async function reconcileAnimeIdentityAudit(
  audit: AnimeIdentityAudit,
  repository: AnimeIdentityRepository,
): Promise<AnimeIdentityAuditReconciliation> {
  if (audit.schemaVersion !== 1 || audit.mode !== "dry-run" ||
      audit.safety.databaseWrites !== 0 || audit.safety.canonicalIdsMinted !== 0) {
    throw new TypeError("Only a safe schema-v1 dry-run identity audit can be reconciled");
  }

  const lookup = new Map<string, ProviderIdentifier>();
  for (const proposal of audit.proposals) {
    for (const identifier of proposal.identifiers) {
      lookup.set(providerIdentifierKey(identifier), identifier);
    }
  }
  for (const record of audit.records) {
    if (record.decision === "provider-only") {
      const identifier = createProviderIdentifier("anilist", record.anilistId);
      lookup.set(providerIdentifierKey(identifier), identifier);
    }
  }

  const snapshot = await repository.readAssignments([...lookup.values()]);
  const assignmentsByKey = new Map<string, typeof snapshot.assignments[number][]>();
  for (const assignment of snapshot.assignments) {
    const key = providerIdentifierKey(assignment.identifier);
    const group = assignmentsByKey.get(key) ?? [];
    group.push(assignment);
    assignmentsByKey.set(key, group);
  }

  const decisions: AnimeIdentityReconciliationDecision[] = [];
  for (const proposal of audit.proposals) {
    const identifiers = [...proposal.identifiers];
    const proposalAssignments = identifiers.flatMap(identifier =>
      assignmentsByKey.get(providerIdentifierKey(identifier)) ?? [],
    );
    const assignedKeys = new Set(proposalAssignments.map(item => providerIdentifierKey(item.identifier)));
    const assignedIdentifiers = identifiers.filter(identifier => assignedKeys.has(providerIdentifierKey(identifier)));
    const missingIdentifiers = identifiers.filter(identifier => !assignedKeys.has(providerIdentifierKey(identifier)));
    const canonicalIds = [...new Set(proposalAssignments.map(item => item.canonicalId))];

    if (canonicalIds.length > 1) {
      decisions.push({
        kind: "cross-provider",
        anilistId: proposal.anilistId,
        malId: proposal.malId,
        disposition: "conflict",
        assignedIdentifiers,
        missingIdentifiers,
      });
      continue;
    }

    if (canonicalIds.length === 0) {
      decisions.push({
        kind: "cross-provider",
        anilistId: proposal.anilistId,
        malId: proposal.malId,
        disposition: "unassigned",
        assignedIdentifiers,
        missingIdentifiers,
      });
      continue;
    }

    const anilistIdentifier = identifiers.find(identifier => identifier.provider === "anilist");
    if (!anilistIdentifier) throw new TypeError("Cross-provider audit proposal is missing its AniList identifier");
    const resolution = resolveAnimeIdentity({
      observed: anilistIdentifier,
      evidence: proposal.evidence,
      assignments: proposalAssignments,
      // Existing canonical assignment is reused; no new ID is generated in reconciliation.
      newCanonicalId: canonicalIds[0]!,
    });

    if (resolution.status === "conflicted") {
      decisions.push({
        kind: "cross-provider",
        anilistId: proposal.anilistId,
        malId: proposal.malId,
        disposition: "conflict",
        assignedIdentifiers,
        missingIdentifiers,
      });
    } else {
      decisions.push({
        kind: "cross-provider",
        anilistId: proposal.anilistId,
        malId: proposal.malId,
        disposition: missingIdentifiers.length ? "attach-to-existing" : "already-linked",
        canonicalId: resolution.identity.canonicalId,
        assignedIdentifiers,
        missingIdentifiers,
      });
    }
  }

  for (const record of audit.records) {
    if (record.decision !== "provider-only") continue;
    const identifier = createProviderIdentifier("anilist", record.anilistId);
    const matches = assignmentsByKey.get(providerIdentifierKey(identifier)) ?? [];
    const canonicalIds = [...new Set(matches.map(item => item.canonicalId))];
    if (canonicalIds.length > 1) {
      throw new TypeError(`Repository returned conflicting assignments for provider-only AniList ID ${record.anilistId}`);
    }
    decisions.push({
      kind: "provider-only",
      anilistId: record.anilistId,
      disposition: canonicalIds.length ? "already-assigned" : "unassigned",
      ...(canonicalIds[0] ? { canonicalId: canonicalIds[0] } : {}),
    });
  }

  const cross = decisions.filter((decision): decision is Extract<AnimeIdentityReconciliationDecision, { kind: "cross-provider" }> => decision.kind === "cross-provider");
  const providerOnly = decisions.filter((decision): decision is Extract<AnimeIdentityReconciliationDecision, { kind: "provider-only" }> => decision.kind === "provider-only");

  return {
    schemaVersion: 1,
    sourceAuditId: audit.auditId,
    repositoryRevision: snapshot.revision,
    safety: { databaseWrites: 0, canonicalIdsMinted: 0 },
    summary: {
      crossProviderUnassigned: cross.filter(item => item.disposition === "unassigned").length,
      crossProviderAttachToExisting: cross.filter(item => item.disposition === "attach-to-existing").length,
      crossProviderAlreadyLinked: cross.filter(item => item.disposition === "already-linked").length,
      crossProviderConflicts: cross.filter(item => item.disposition === "conflict").length,
      providerOnlyUnassigned: providerOnly.filter(item => item.disposition === "unassigned").length,
      providerOnlyAlreadyAssigned: providerOnly.filter(item => item.disposition === "already-assigned").length,
      catalogueConflictsExcluded: audit.conflicts.length,
    },
    decisions,
  };
}
