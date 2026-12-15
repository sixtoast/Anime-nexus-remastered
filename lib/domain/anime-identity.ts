/**
 * Provider-neutral anime identity contracts.
 *
 * This module is deliberately independent of Next.js, React and provider SDKs.
 * Provider identifiers are evidence attached to a canonical anime entity; they
 * are never interchangeable numeric IDs.
 */

export const ANIME_IDENTITY_PROVIDERS = [
  "anilist",
  "mal",
  "kitsu",
  "shikimori",
  "tmdb",
  "tvdb",
  "imdb",
  "anidb",
  "simkl",
  "watchmode",
  "animethemes",
  "wikidata",
  "mangadex",
  "fanart",
] as const;

export type AnimeIdentityProvider =
  (typeof ANIME_IDENTITY_PROVIDERS)[number];

declare const canonicalAnimeIdBrand: unique symbol;

/** Opaque Nexus-owned identity. It must not contain a provider's native ID. */
export type CanonicalAnimeId = string & {
  readonly [canonicalAnimeIdBrand]: true;
};

export interface ProviderIdentifier {
  readonly provider: AnimeIdentityProvider;
  /** Preserve the provider's native representation as a string. */
  readonly id: string;
}

export type IdentityMappingMethod =
  | "provider-native"
  | "provider-cross-reference"
  | "verified-dataset"
  | "manual-review"
  | "title-match"
  | "import";

export interface IdentityMappingEvidence {
  readonly source: ProviderIdentifier;
  readonly target: ProviderIdentifier;
  readonly method: IdentityMappingMethod;
  readonly confidence: number;
  readonly observedAt: string;
  readonly evidenceRef?: string;
}

export type IdentityUnresolvedReason =
  | "ambiguous-title"
  | "missing-provider-id"
  | "conflicting-mappings"
  | "insufficient-evidence";

interface IdentityRecordBase {
  readonly identifiers: readonly ProviderIdentifier[];
  readonly evidence: readonly IdentityMappingEvidence[];
}

export interface ResolvedAnimeIdentity extends IdentityRecordBase {
  readonly state: "resolved";
  readonly canonicalId: CanonicalAnimeId;
  /** Whether this record has one provider ID or a verified cross-provider mapping. */
  readonly mappingStatus: "provider-only" | "cross-provider-verified";
}

export interface UnresolvedAnimeIdentity extends IdentityRecordBase {
  readonly state: "unresolved";
  readonly canonicalId: null;
  readonly reason: IdentityUnresolvedReason;
}

export interface IdentityAssignment {
  readonly identifier: ProviderIdentifier;
  readonly canonicalId: CanonicalAnimeId;
}

export type IdentityConflictReason =
  | "canonical-assignment-conflict"
  | "provider-identifier-collision";

export interface ConflictedAnimeIdentity extends IdentityRecordBase {
  readonly state: "conflicted";
  readonly canonicalId: null;
  readonly reason: IdentityConflictReason;
  readonly conflicts: readonly IdentityAssignment[];
  readonly conflictEvidence: readonly IdentityMappingEvidence[];
}

export type AnimeIdentityRecord =
  | ResolvedAnimeIdentity
  | UnresolvedAnimeIdentity
  | ConflictedAnimeIdentity;

const PROVIDER_ID_PATTERNS: Partial<
  Record<AnimeIdentityProvider, RegExp>
> = {
  anilist: /^[1-9]\d*$/,
  mal: /^[1-9]\d*$/,
  kitsu: /^[1-9]\d*$/,
  shikimori: /^[1-9]\d*$/,
  tmdb: /^[1-9]\d*$/,
  tvdb: /^[1-9]\d*$/,
  anidb: /^[1-9]\d*$/,
  simkl: /^[1-9]\d*$/,
  watchmode: /^[1-9]\d*$/,
  animethemes: /^[1-9]\d*$/,
  imdb: /^tt\d+$/i,
  wikidata: /^Q\d+$/i,
};

const PROVIDER_SET = new Set<string>(ANIME_IDENTITY_PROVIDERS);

/** Build a Nexus-owned ID from an opaque token supplied by the identity store. */
export function createCanonicalAnimeId(
  opaqueToken: string,
): CanonicalAnimeId {
  const token = opaqueToken.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._~-]{9,127}$/.test(token) || /^\d+$/.test(token)) {
    throw new TypeError("Canonical anime ID token is invalid");
  }
  return `anime:${token}` as CanonicalAnimeId;
}

export function parseCanonicalAnimeId(
  value: string,
): CanonicalAnimeId | null {
  if (!value.startsWith("anime:")) return null;
  const token = value.slice("anime:".length);
  try {
    return createCanonicalAnimeId(token);
  } catch {
    return null;
  }
}

export function createProviderIdentifier(
  provider: AnimeIdentityProvider,
  rawId: string | number,
): ProviderIdentifier {
  if (!PROVIDER_SET.has(provider)) {
    throw new TypeError(`Unsupported anime identity provider: ${String(provider)}`);
  }
  const id = String(rawId).trim();
  if (!id || /\s/.test(id)) {
    throw new TypeError("Provider ID must be a non-empty token");
  }
  const pattern = PROVIDER_ID_PATTERNS[provider];
  if (pattern && !pattern.test(id)) {
    throw new TypeError(`Invalid ${provider} provider ID: ${id}`);
  }
  return { provider, id };
}

export function providerIdentifierKey(
  identifier: ProviderIdentifier,
): string {
  return `${identifier.provider}:${identifier.id}`;
}

export function createIdentityMappingEvidence(input: {
  source: ProviderIdentifier;
  target: ProviderIdentifier;
  method: IdentityMappingMethod;
  confidence: number;
  observedAt: string;
  evidenceRef?: string;
}): IdentityMappingEvidence {
  if (
    !Number.isFinite(input.confidence) ||
    input.confidence < 0 ||
    input.confidence > 1
  ) {
    throw new RangeError("Mapping confidence must be between 0 and 1");
  }
  if (!Number.isFinite(Date.parse(input.observedAt))) {
    throw new TypeError("Mapping evidence requires a valid timestamp");
  }
  return { ...input };
}

/**
 * A title match is always provisional, even when a heuristic assigns a high
 * score. Only independently grounded evidence can authorise a cross-provider
 * mapping.
 */
export function isAuthoritativeIdentityMapping(
  evidence: IdentityMappingEvidence,
): boolean {
  return (
    evidence.method !== "title-match" &&
    evidence.confidence >= 0.85
  );
}

export function createResolvedAnimeIdentity(input: {
  canonicalId: CanonicalAnimeId;
  identifiers: readonly ProviderIdentifier[];
  mappingStatus: "provider-only" | "cross-provider-verified";
  evidence?: readonly IdentityMappingEvidence[];
}): ResolvedAnimeIdentity {
  if (!input.identifiers.length) {
    throw new TypeError("A resolved anime identity needs a provider identifier");
  }

  const identifierKeys = new Set(input.identifiers.map(providerIdentifierKey));
  const providers = new Set(input.identifiers.map((identifier) => identifier.provider));
  const evidence = [...(input.evidence ?? [])];

  if (input.mappingStatus === "provider-only" && input.identifiers.length !== 1) {
    throw new TypeError("Provider-only identity must contain exactly one provider identifier");
  }

  if (input.mappingStatus === "cross-provider-verified") {
    const hasIndependentMapping = evidence.some((item) =>
      isAuthoritativeIdentityMapping(item) &&
      item.source.provider !== item.target.provider &&
      identifierKeys.has(providerIdentifierKey(item.source)) &&
      identifierKeys.has(providerIdentifierKey(item.target)),
    );
    if (providers.size < 2 || !hasIndependentMapping) {
      throw new TypeError("Cross-provider identity requires authoritative evidence linking distinct providers");
    }
  }

  return {
    state: "resolved",
    canonicalId: input.canonicalId,
    mappingStatus: input.mappingStatus,
    identifiers: [...input.identifiers],
    evidence,
  };
}

export function createUnresolvedAnimeIdentity(input: {
  identifiers?: readonly ProviderIdentifier[];
  evidence?: readonly IdentityMappingEvidence[];
  reason: IdentityUnresolvedReason;
}): UnresolvedAnimeIdentity {
  return {
    state: "unresolved",
    canonicalId: null,
    identifiers: [...(input.identifiers ?? [])],
    evidence: [...(input.evidence ?? [])],
    reason: input.reason,
  };
}

export function createConflictedAnimeIdentity(input: {
  identifiers: readonly ProviderIdentifier[];
  evidence?: readonly IdentityMappingEvidence[];
  conflicts: readonly IdentityAssignment[];
  reason?: IdentityConflictReason;
  conflictEvidence?: readonly IdentityMappingEvidence[];
}): ConflictedAnimeIdentity {
  const distinctConflicts = new Set(
    input.conflicts.map((item) =>
      `${providerIdentifierKey(item.identifier)}=>${item.canonicalId}`,
    ),
  );
  const hasAssignmentConflict = distinctConflicts.size >= 2;
  const identifiersByProvider = new Map<string, Set<string>>();
  for (const identifier of input.identifiers) {
    const ids = identifiersByProvider.get(identifier.provider) ?? new Set<string>();
    ids.add(identifier.id);
    identifiersByProvider.set(identifier.provider, ids);
  }
  const hasProviderCollision = [...identifiersByProvider.values()].some(ids => ids.size > 1);
  const reason = input.reason ?? (
    hasAssignmentConflict ? "canonical-assignment-conflict" : "provider-identifier-collision"
  );
  const conflictEvidence = [...(input.conflictEvidence ?? [])];

  if (reason === "canonical-assignment-conflict" && !hasAssignmentConflict) {
    throw new TypeError("A canonical assignment conflict requires at least two distinct competing assignments");
  }
  if (
    reason === "provider-identifier-collision" &&
    (!hasProviderCollision || conflictEvidence.length === 0)
  ) {
    throw new TypeError("A provider identifier collision requires multiple IDs in one provider namespace and supporting mapping evidence");
  }

  return {
    state: "conflicted",
    canonicalId: null,
    reason,
    identifiers: [...input.identifiers],
    evidence: [...(input.evidence ?? [])],
    conflicts: [...input.conflicts],
    conflictEvidence,
  };
}): ConflictedAnimeIdentity {
  const distinctConflicts = new Set(
    input.conflicts.map((item) =>
      `${providerIdentifierKey(item.identifier)}=>${item.canonicalId}`,
    ),
  );
  if (distinctConflicts.size < 2) {
    throw new TypeError("A conflict requires at least two distinct identifier-to-canonical assignments");
  }
  return {
    state: "conflicted",
    canonicalId: null,
    identifiers: [...input.identifiers],
    evidence: [...(input.evidence ?? [])],
    conflicts: [...input.conflicts],
  };
}
