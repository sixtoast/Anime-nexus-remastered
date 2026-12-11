import {
  createIdentityMappingEvidence,
  createProviderIdentifier,
  type IdentityMappingEvidence,
  type ProviderIdentifier,
} from "./anime-identity.ts";

export type ProviderMappingStatus =
  | "provider-only"
  | "cross-provider-verified";

export interface AniListIdentityObservation {
  readonly anilistId: number;
  readonly malId: number | null;
  readonly observedAt: string;
}

export interface AniListIdentityEvidence {
  readonly identifiers: readonly ProviderIdentifier[];
  readonly evidence: readonly IdentityMappingEvidence[];
  readonly mappingStatus: ProviderMappingStatus;
}

/**
 * Translate AniList's explicit idMal cross-reference into domain evidence.
 * This observes a provider mapping; it does not mint or persist a Nexus ID.
 */
export function mapAniListIdentityObservation(
  input: AniListIdentityObservation,
): AniListIdentityEvidence {
  const anilist = createProviderIdentifier("anilist", input.anilistId);
  if (!Number.isFinite(Date.parse(input.observedAt))) {
    throw new TypeError("AniList identity observation requires a valid timestamp");
  }

  if (input.malId === null) {
    return {
      identifiers: [anilist],
      evidence: [],
      mappingStatus: "provider-only",
    };
  }

  const mal = createProviderIdentifier("mal", input.malId);
  const evidence = createIdentityMappingEvidence({
    source: anilist,
    target: mal,
    method: "provider-cross-reference",
    confidence: 1,
    observedAt: input.observedAt,
    evidenceRef: "AniList Media.idMal",
  });

  return {
    identifiers: [anilist, mal],
    evidence: [evidence],
    mappingStatus: "cross-provider-verified",
  };
}
