import {
  createResolvedAnimeIdentity,
  createConflictedAnimeIdentity,
  isAuthoritativeIdentityMapping,
  providerIdentifierKey,
  type CanonicalAnimeId,
  type IdentityAssignment,
  type IdentityMappingEvidence,
  type ProviderIdentifier,
} from "./anime-identity.ts";

export type IdentityResolutionDisposition =
  | "matched-existing"
  | "created-provider-only"
  | "created-cross-provider";

export type IdentityResolutionResult =
  | {
      status: "resolved";
      disposition: IdentityResolutionDisposition;
      identity: ReturnType<typeof createResolvedAnimeIdentity>;
    }
  | {
      status: "conflicted";
      identity: ReturnType<typeof createConflictedAnimeIdentity>;
    };

export interface ResolveAnimeIdentityInput {
  /** The provider-native record being resolved. */
  readonly observed: ProviderIdentifier;
  /** Candidate mappings. Title matches remain evidence only, never merge edges. */
  readonly evidence: readonly IdentityMappingEvidence[];
  /** Existing provider-ID to Nexus-ID assignments from the identity repository. */
  readonly assignments: readonly IdentityAssignment[];
  /** A fresh Nexus-owned opaque ID, used only if no existing assignment matches. */
  readonly newCanonicalId: CanonicalAnimeId;
}

function connectedIdentifiers(
  observed: ProviderIdentifier,
  evidence: readonly IdentityMappingEvidence[],
): Map<string, ProviderIdentifier> {
  const adjacency = new Map<string, ProviderIdentifier[]>();

  for (const item of evidence) {
    if (
      !isAuthoritativeIdentityMapping(item) ||
      item.source.provider === item.target.provider
    ) {
      continue;
    }
    const sourceKey = providerIdentifierKey(item.source);
    const targetKey = providerIdentifierKey(item.target);
    adjacency.set(sourceKey, [...(adjacency.get(sourceKey) ?? []), item.target]);
    adjacency.set(targetKey, [...(adjacency.get(targetKey) ?? []), item.source]);
  }

  const visited = new Map<string, ProviderIdentifier>();
  const queue: ProviderIdentifier[] = [observed];

  while (queue.length) {
    const current = queue.shift()!;
    const key = providerIdentifierKey(current);
    if (visited.has(key)) continue;
    visited.set(key, current);
    for (const neighbour of adjacency.get(key) ?? []) {
      if (!visited.has(providerIdentifierKey(neighbour))) queue.push(neighbour);
    }
  }

  return visited;
}

function relevantEvidence(
  identifiers: Map<string, ProviderIdentifier>,
  evidence: readonly IdentityMappingEvidence[],
): IdentityMappingEvidence[] {
  return evidence.filter((item) => {
    const sourceInComponent = identifiers.has(providerIdentifierKey(item.source));
    const targetInComponent = identifiers.has(providerIdentifierKey(item.target));
    if (isAuthoritativeIdentityMapping(item)) {
      return sourceInComponent && targetInComponent;
    }
    // Preserve provisional evidence directly attached to the resolved component,
    // but never traverse it or add its target as an identity alias.
    return sourceInComponent || targetInComponent;
  });
}

/**
 * Resolve one provider record against known identity assignments.
 *
 * Only authoritative cross-provider evidence joins identifiers into one
 * component. Existing assignments win when they agree. If the component points
 * at multiple canonical IDs, return an explicit conflict and do not merge.
 */
export function resolveAnimeIdentity(
  input: ResolveAnimeIdentityInput,
): IdentityResolutionResult {
  const component = connectedIdentifiers(input.observed, input.evidence);
  const identifiers = [...component.values()].sort((a, b) =>
    providerIdentifierKey(a).localeCompare(providerIdentifierKey(b)),
  );
  const componentKeys = new Set(component.keys());
  const matchingAssignments = input.assignments.filter((assignment) =>
    componentKeys.has(providerIdentifierKey(assignment.identifier)),
  );
  const canonicalIds = [
    ...new Set(matchingAssignments.map((assignment) => assignment.canonicalId)),
  ].sort();

  const evidence = relevantEvidence(component, input.evidence);

  const identifiersByProvider = new Map<string, Set<string>>();
  for (const identifier of identifiers) {
    const providerIds = identifiersByProvider.get(identifier.provider) ?? new Set<string>();
    providerIds.add(identifier.id);
    identifiersByProvider.set(identifier.provider, providerIds);
  }
  const providerCollision = [...identifiersByProvider.values()].some(ids => ids.size > 1);

  if (canonicalIds.length > 1 || providerCollision) {
    return {
      status: "conflicted",
      identity: createConflictedAnimeIdentity({
        identifiers,
        evidence,
        conflicts: matchingAssignments,
        ...(providerCollision
          ? {
              reason: "provider-identifier-collision" as const,
              conflictEvidence: evidence.filter(item =>
                isAuthoritativeIdentityMapping(item) &&
                componentKeys.has(providerIdentifierKey(item.source)) &&
                componentKeys.has(providerIdentifierKey(item.target)),
              ),
            }
          : { reason: "canonical-assignment-conflict" as const }),
      }),
    };
  }

  const mappingStatus =
    new Set(identifiers.map((identifier) => identifier.provider)).size > 1
      ? "cross-provider-verified"
      : "provider-only";

  const canonicalId = canonicalIds[0] ?? input.newCanonicalId;
  const identity = createResolvedAnimeIdentity({
    canonicalId,
    identifiers,
    mappingStatus,
    evidence,
  });

  return {
    status: "resolved",
    disposition: matchingAssignments.length
      ? "matched-existing"
      : mappingStatus === "cross-provider-verified"
        ? "created-cross-provider"
        : "created-provider-only",
    identity,
  };
}
