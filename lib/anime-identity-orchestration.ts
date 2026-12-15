import { randomUUID } from "node:crypto";
import {
  createCanonicalAnimeId,
  providerIdentifierKey,
  type IdentityAssignment,
  type IdentityMappingEvidence,
  type ProviderIdentifier,
  type ResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import { resolveAnimeIdentity, type IdentityResolutionResult } from "./domain/anime-identity-resolver.ts";
import {
  AnimeIdentityAssignmentConflictError,
  AnimeIdentityRevisionConflictError,
  type AnimeIdentityRepository,
} from "./anime-identity-repository.ts";

export type PersistedIdentityResolution =
  | {
      readonly status: "resolved";
      readonly disposition: "matched-existing" | "created-provider-only" | "created-cross-provider";
      readonly identity: ResolvedAnimeIdentity;
      readonly persisted: boolean;
      readonly attempts: number;
    }
  | {
      readonly status: "conflicted";
      readonly identity: Extract<IdentityResolutionResult, { status: "conflicted" }>["identity"];
      readonly persisted: false;
      readonly attempts: number;
    };

export interface ResolveAndPersistAnimeIdentityInput {
  readonly repository: AnimeIdentityRepository;
  readonly observed: ProviderIdentifier;
  readonly evidence: readonly IdentityMappingEvidence[];
  /** Bounded retry count for concurrent repository writes. Defaults to three. */
  readonly maxAttempts?: number;
}

function collectLookupIdentifiers(
  observed: ProviderIdentifier,
  evidence: readonly IdentityMappingEvidence[],
): ProviderIdentifier[] {
  const unique = new Map<string, ProviderIdentifier>();
  unique.set(providerIdentifierKey(observed), observed);
  for (const item of evidence) {
    unique.set(providerIdentifierKey(item.source), item.source);
    unique.set(providerIdentifierKey(item.target), item.target);
  }
  return [...unique.values()];
}

function hasCompleteAssignment(
  identity: ResolvedAnimeIdentity,
  assignments: readonly IdentityAssignment[],
): boolean {
  const byIdentifier = new Map(
    assignments.map(assignment => [
      providerIdentifierKey(assignment.identifier),
      assignment.canonicalId,
    ]),
  );
  return identity.identifiers.every(identifier =>
    byIdentifier.get(providerIdentifierKey(identifier)) === identity.canonicalId,
  );
}

/**
 * Resolve provider identity evidence and persist missing aliases safely.
 *
 * The pure resolver decides identity membership; the repository is the
 * authority for existing canonical assignments. A bounded retry handles
 * another server instance winning the revision/alias race between read and
 * commit. Conflicting evidence is returned to the caller and never persisted.
 */
export async function resolveAndPersistAnimeIdentity(
  input: ResolveAndPersistAnimeIdentityInput,
): Promise<PersistedIdentityResolution> {
  const maxAttempts = input.maxAttempts ?? 3;
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) {
    throw new RangeError("maxAttempts must be an integer between 1 and 5");
  }

  const lookupIdentifiers = collectLookupIdentifiers(input.observed, input.evidence);
  let lastConflict: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const snapshot = await input.repository.readAssignments(lookupIdentifiers);
    const resolution = resolveAnimeIdentity({
      observed: input.observed,
      evidence: input.evidence,
      assignments: snapshot.assignments,
      newCanonicalId: createCanonicalAnimeId(randomUUID()),
    });

    if (resolution.status === "conflicted") {
      return {
        status: "conflicted",
        identity: resolution.identity,
        persisted: false,
        attempts: attempt,
      };
    }

    if (hasCompleteAssignment(resolution.identity, snapshot.assignments)) {
      return {
        ...resolution,
        persisted: false,
        attempts: attempt,
      };
    }

    try {
      await input.repository.commitResolved(resolution.identity, snapshot.revision);
      return {
        ...resolution,
        persisted: true,
        attempts: attempt,
      };
    } catch (error) {
      if (
        error instanceof AnimeIdentityRevisionConflictError ||
        error instanceof AnimeIdentityAssignmentConflictError
      ) {
        lastConflict = error;
        continue;
      }
      throw error;
    }
  }

  throw lastConflict ?? new Error("Anime identity resolution could not be committed");
}
