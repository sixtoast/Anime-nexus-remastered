import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { CandidateAvailabilityEvidence, CandidateEligibilityFacts } from "./recommendation-eligibility.ts";

export type EligibilityFactField = keyof CandidateEligibilityFacts;
export interface EligibilityMetadataFreshnessPolicy {
  readonly policyVersion: string;
  /** Maximum age of retrieval evidence for each field, in milliseconds. */
  readonly maxAgeMsByField: Readonly<Record<EligibilityFactField, number>>;
}
export interface EligibilityFactProvenance {
  readonly source: string;
  readonly sourceField: string;
  readonly sourceRef: string;
  readonly observedAt: string;
  readonly retrievedAt: string;
  readonly freshness: "current" | "stale" | "unknown";
}
export interface SourceAttributedEligibilityRecord {
  readonly schemaVersion: 1;
  readonly canonicalId: CanonicalAnimeId;
  readonly catalogueSnapshotId: string;
  readonly capturedAt: string;
  readonly facts: CandidateEligibilityFacts;
  readonly provenance: Partial<Record<EligibilityFactField, EligibilityFactProvenance>>;
}
export interface EligibilityMetadataHydrationResult {
  readonly factsById: ReadonlyMap<CanonicalAnimeId, CandidateEligibilityFacts>;
  readonly diagnostics: {
    readonly requestedCandidateCount: number;
    readonly metadataRecordCount: number;
    readonly missingRecordCount: number;
    readonly currentFieldCount: number;
    readonly staleFieldCount: number;
    readonly unknownFieldCount: number;
    readonly missingProvenanceFieldCount: number;
    readonly freshnessPolicyVersion: string;
  };
}
const FIELDS: readonly EligibilityFactField[] = [
  "releaseStatus", "format", "episodes", "episodeDurationMinutes", "totalRuntimeMinutes",
  "releaseYear", "audioLanguages", "hasDub", "contentTags", "availability",
];
const FORMATS = new Set(["TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC", "MANGA"]);
const RELEASE_STATUSES = new Set(["FINISHED", "RELEASING", "NOT_YET_RELEASED", "CANCELLED", "HIATUS"]);
const EMPTY: CandidateEligibilityFacts = {
  releaseStatus: null, format: null, episodes: null, episodeDurationMinutes: null, totalRuntimeMinutes: null,
  releaseYear: null, audioLanguages: null, hasDub: null, contentTags: null, availability: null,
};
const canonicalTime = (value: string) =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

function validateProvenance(value: EligibilityFactProvenance, now: string, capturedAt: string): void {
  if (!value || typeof value !== "object" ||
      typeof value.source !== "string" || !value.source.trim() ||
      typeof value.sourceField !== "string" || !value.sourceField.trim() ||
      typeof value.sourceRef !== "string" || !value.sourceRef.trim()) {
    throw new TypeError("Eligibility provenance requires source, sourceField and sourceRef");
  }
  if (!["current", "stale", "unknown"].includes(value.freshness)) {
    throw new TypeError("Eligibility provenance freshness value is invalid");
  }
  if (!canonicalTime(value.observedAt) || !canonicalTime(value.retrievedAt)) {
    throw new TypeError("Eligibility provenance timestamps must be canonical ISO timestamps");
  }
  const observedAt = Date.parse(value.observedAt);
  const retrievedAt = Date.parse(value.retrievedAt);
  if (observedAt > Date.parse(now) || retrievedAt > Date.parse(now)) {
    throw new TypeError("Eligibility provenance cannot be observed or retrieved in the future");
  }
  if (observedAt > retrievedAt) {
    throw new TypeError("Eligibility observation cannot post-date its retrieval");
  }
  if (observedAt > Date.parse(capturedAt) || retrievedAt > Date.parse(capturedAt)) {
    throw new TypeError("Eligibility provenance cannot post-date its catalogue snapshot capture");
  }
}

function validateStringList(value: unknown, field: string): void {
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !item.trim())) {
    throw new TypeError(`Eligibility fact ${field} must be an array of non-empty strings`);
  }
}
function validateAvailability(value: unknown): asserts value is readonly CandidateAvailabilityEvidence[] {
  if (!Array.isArray(value)) throw new TypeError("Eligibility fact availability must be an array");
  for (const item of value) {
    if (!item || typeof item !== "object" ||
        typeof item.region !== "string" || !item.region.trim() ||
        !(item.providerId === null || (typeof item.providerId === "string" && !!item.providerId.trim())) ||
        !["available", "unavailable"].includes(item.status) ||
        !["provider", "region-complete"].includes(item.coverage) ||
        typeof item.source !== "string" || !item.source.trim() ||
        !canonicalTime(item.verifiedAt) || !canonicalTime(item.expiresAt) ||
        Date.parse(item.expiresAt) <= Date.parse(item.verifiedAt)) {
      throw new TypeError("Eligibility availability evidence is malformed");
    }
    if (item.coverage === "provider" && item.providerId === null) {
      throw new TypeError("Provider availability evidence requires a provider ID");
    }
    if (item.coverage === "region-complete" && item.providerId !== null) {
      throw new TypeError("Region-complete availability evidence cannot name one provider");
    }
  }
}
function validateFact(field: EligibilityFactField, value: unknown): void {
  switch (field) {
    case "releaseStatus":
      if (typeof value !== "string" || !RELEASE_STATUSES.has(value)) throw new TypeError("Eligibility fact releaseStatus is invalid");
      return;
    case "format":
      if (typeof value !== "string" || !FORMATS.has(value)) throw new TypeError("Eligibility fact format is invalid");
      return;
    case "episodes":
      if (!Number.isInteger(value) || (value as number) < 1) throw new TypeError("Eligibility fact episodes must be a positive integer");
      return;
    case "episodeDurationMinutes":
    case "totalRuntimeMinutes":
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
        throw new TypeError(`Eligibility fact ${field} must be a positive finite number`);
      }
      return;
    case "releaseYear":
      if (!Number.isInteger(value) || (value as number) < 1900) throw new TypeError("Eligibility fact releaseYear is invalid");
      return;
    case "audioLanguages":
    case "contentTags":
      validateStringList(value, field);
      return;
    case "hasDub":
      if (typeof value !== "boolean") throw new TypeError("Eligibility fact hasDub must be boolean");
      return;
    case "availability":
      validateAvailability(value);
      return;
  }
}

/** Non-null facts without provenance and stale/unknown facts are downgraded to null. */
export function hydrateCandidateEligibilityMetadata(input: {
  readonly candidateIds: readonly CanonicalAnimeId[];
  readonly recordsById: ReadonlyMap<CanonicalAnimeId, SourceAttributedEligibilityRecord>;
  readonly catalogueSnapshotId: string;
  readonly freshnessPolicy: EligibilityMetadataFreshnessPolicy;
  readonly now: string;
}): EligibilityMetadataHydrationResult {
  if (!input.catalogueSnapshotId.trim()) throw new TypeError("A catalogue snapshot ID is required");
  if (!canonicalTime(input.now)) throw new TypeError("Eligibility hydration requires a canonical current timestamp");
  if (!input.freshnessPolicy || typeof input.freshnessPolicy.policyVersion !== "string" ||
      !input.freshnessPolicy.policyVersion.trim() || input.freshnessPolicy.policyVersion.length > 64) {
    throw new TypeError("Eligibility freshness policy requires a non-empty version of at most 64 characters");
  }
  const freshnessFields = Object.keys(input.freshnessPolicy.maxAgeMsByField ?? {}).sort();
  const expectedFreshnessFields = [...FIELDS].sort();
  if (freshnessFields.length !== expectedFreshnessFields.length ||
      freshnessFields.some((field, index) => field !== expectedFreshnessFields[index])) {
    throw new TypeError("Eligibility freshness policy must define exactly one maximum age for every field");
  }
  for (const field of FIELDS) {
    const maxAge = input.freshnessPolicy.maxAgeMsByField[field];
    if (!Number.isFinite(maxAge) || maxAge <= 0) {
      throw new RangeError(`Eligibility maximum age for ${field} must be a positive finite number`);
    }
  }
  if (new Set(input.candidateIds).size !== input.candidateIds.length) throw new TypeError("Candidate IDs must be unique during metadata hydration");
  const factsById = new Map<CanonicalAnimeId, CandidateEligibilityFacts>();
  let metadataRecordCount = 0, missingRecordCount = 0, currentFieldCount = 0;
  let staleFieldCount = 0, unknownFieldCount = 0, missingProvenanceFieldCount = 0;
  for (const id of input.candidateIds) {
    const record = input.recordsById.get(id);
    if (!record) {
      factsById.set(id, EMPTY);
      missingRecordCount++;
      unknownFieldCount += FIELDS.length;
      continue;
    }
    metadataRecordCount++;
    if (record.schemaVersion !== 1 || record.canonicalId !== id) {
      throw new TypeError("Eligibility metadata record identity or schema is invalid");
    }
    if (record.catalogueSnapshotId !== input.catalogueSnapshotId) {
      throw new TypeError("Eligibility metadata belongs to a different catalogue snapshot");
    }
    if (!canonicalTime(record.capturedAt) || Date.parse(record.capturedAt) > Date.parse(input.now)) {
      throw new TypeError("Eligibility metadata capture timestamp is invalid or in the future");
    }
    if (!record.facts || typeof record.facts !== "object" || !record.provenance || typeof record.provenance !== "object") {
      throw new TypeError("Eligibility metadata facts and provenance must be objects");
    }
    const hydrated = { ...EMPTY } as CandidateEligibilityFacts;
    for (const field of FIELDS) {
      const value = record.facts[field];
      if (value === null || value === undefined) {
        unknownFieldCount++;
        continue;
      }
      validateFact(field, value);
      const provenance = record.provenance[field];
      if (!provenance) {
        missingProvenanceFieldCount++;
        unknownFieldCount++;
        continue;
      }
      validateProvenance(provenance, input.now, record.capturedAt);
      if (provenance.freshness === "stale" ||
          Date.parse(input.now) - Date.parse(provenance.retrievedAt) >
            input.freshnessPolicy.maxAgeMsByField[field]) {
        staleFieldCount++;
        unknownFieldCount++;
        continue;
      }
      if (provenance.freshness === "unknown") {
        unknownFieldCount++;
        continue;
      }
      (hydrated as unknown as Record<EligibilityFactField, unknown>)[field] = value;
      currentFieldCount++;
    }
    factsById.set(id, hydrated);
  }
  return {
    factsById,
    diagnostics: {
      requestedCandidateCount: input.candidateIds.length,
      metadataRecordCount,
      missingRecordCount,
      currentFieldCount,
      staleFieldCount,
      unknownFieldCount,
      missingProvenanceFieldCount,
      freshnessPolicyVersion: input.freshnessPolicy.policyVersion,
    },
  };
}
