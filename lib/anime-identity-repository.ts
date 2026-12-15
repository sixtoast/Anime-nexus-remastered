import {
  providerIdentifierKey,
  type CanonicalAnimeId,
  type IdentityAssignment,
  type ProviderIdentifier,
  type ResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";

/**
 * Persistence boundary for Nexus-owned anime identities.
 *
 * Implementations must make commitResolved atomic across the canonical record
 * and every provider-identifier assignment. Provider IDs are lookup keys only;
 * they must never be used to derive canonical IDs.
 */
export interface AnimeIdentityRepositorySnapshot {
  readonly revision: number;
}

export interface ResolvedAnimeIdentityBatch extends AnimeIdentityRepositorySnapshot {
  /** Exact assignments for the requested provider identifiers. */
  readonly assignments: readonly IdentityAssignment[];
  /** Complete, unique Nexus identities for the canonical IDs in assignments. */
  readonly identities: readonly ResolvedAnimeIdentity[];
}

export interface AnimeIdentityRepository {
  readAssignments(
    identifiers: readonly ProviderIdentifier[],
  ): Promise<AnimeIdentityRepositorySnapshot & {
    readonly assignments: readonly IdentityAssignment[];
  }>;

  /**
   * Resolve a batch of provider identifiers to complete canonical identities
   * in one consistent repository snapshot. Implementations must not perform
   * one database round-trip per identifier.
   */
  readResolvedIdentities(
    identifiers: readonly ProviderIdentifier[],
  ): Promise<ResolvedAnimeIdentityBatch>;

  readByCanonicalId(
    canonicalId: CanonicalAnimeId,
  ): Promise<ResolvedAnimeIdentity | null>;

  readByIdentifier(
    identifier: ProviderIdentifier,
  ): Promise<ResolvedAnimeIdentity | null>;

  /**
   * Atomically persist one resolved identity and all of its provider aliases.
   * Must reject stale revisions and any identifier already assigned to a
   * different canonical ID. It must not silently merge canonical entities.
   */
  commitResolved(
    identity: ResolvedAnimeIdentity,
    expectedRevision: number,
  ): Promise<AnimeIdentityRepositorySnapshot>;
}

export class AnimeIdentityRevisionConflictError extends Error {
  readonly expectedRevision: number;
  readonly actualRevision: number;

  constructor(expectedRevision: number, actualRevision: number) {
    super(`Anime identity revision conflict: expected ${expectedRevision}, found ${actualRevision}`);
    this.name = "AnimeIdentityRevisionConflictError";
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

export class AnimeIdentityAssignmentConflictError extends Error {
  readonly identifierKey: string;
  readonly existingCanonicalId: CanonicalAnimeId;
  readonly requestedCanonicalId: CanonicalAnimeId;

  constructor(
    identifier: ProviderIdentifier,
    existingCanonicalId: CanonicalAnimeId,
    requestedCanonicalId: CanonicalAnimeId,
  ) {
    const identifierKey = providerIdentifierKey(identifier);
    super(`Provider identifier ${identifierKey} is already assigned to a different canonical anime`);
    this.name = "AnimeIdentityAssignmentConflictError";
    this.identifierKey = identifierKey;
    this.existingCanonicalId = existingCanonicalId;
    this.requestedCanonicalId = requestedCanonicalId;
  }
}

/** Validate a repository batch response before passing assignments to resolver. */
export function validateIdentityAssignments(
  identifiers: readonly ProviderIdentifier[],
  assignments: readonly IdentityAssignment[],
): readonly IdentityAssignment[] {
  const requested = new Set(identifiers.map(providerIdentifierKey));
  const seen = new Set<string>();

  for (const assignment of assignments) {
    const key = providerIdentifierKey(assignment.identifier);
    if (!requested.has(key)) {
      throw new TypeError(`Identity repository returned an unrequested assignment: ${key}`);
    }
    if (seen.has(key)) {
      throw new TypeError(`Identity repository returned duplicate assignments for: ${key}`);
    }
    seen.add(key);
  }

  return assignments;
}
