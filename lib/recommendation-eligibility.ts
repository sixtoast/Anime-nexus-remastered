import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { AnimeFormat, RecommendationHardConstraints, RecommendationRequest } from "./domain/recommendation.ts";

export interface CandidateAvailabilityEvidence {
  readonly region: string;
  readonly providerId: string | null;
  readonly status: "available" | "unavailable";
  readonly coverage: "provider" | "region-complete";
  readonly source: string;
  readonly verifiedAt: string;
  readonly expiresAt: string;
}
export type CandidateReleaseStatus = "FINISHED" | "RELEASING" | "NOT_YET_RELEASED" | "CANCELLED" | "HIATUS";

export interface CandidateEligibilityFacts {
  /** AniList release lifecycle; optional for older metadata records, null when unknown. */
  readonly releaseStatus?: CandidateReleaseStatus | null;
  readonly format: AnimeFormat | null;
  readonly episodes: number | null;
  readonly episodeDurationMinutes: number | null;
  readonly totalRuntimeMinutes: number | null;
  readonly releaseYear: number | null;
  readonly audioLanguages: readonly string[] | null;
  readonly hasDub: boolean | null;
  readonly contentTags: readonly string[] | null;
  readonly availability: readonly CandidateAvailabilityEvidence[] | null;
}
export interface CandidateEligibilityRecord {
  readonly canonicalId: CanonicalAnimeId;
  readonly facts: CandidateEligibilityFacts;
}
export interface DeferredAnime {
  readonly canonicalId: CanonicalAnimeId;
  /** A not-now suppression expires at this instant; it is not a permanent dislike. */
  readonly deferredUntil: string;
}
export interface RecommendationEligibilityUserState {
  readonly blockedIds: readonly CanonicalAnimeId[];
  readonly hiddenIds: readonly CanonicalAnimeId[];
  readonly alreadySeenIds: readonly CanonicalAnimeId[];
  readonly inProgressIds: readonly CanonicalAnimeId[];
  readonly deferred: readonly DeferredAnime[];
}
export type EligibilityReasonCode =
  | "explicitly-blocked" | "hidden" | "already-seen" | "already-in-progress" | "temporarily-deferred"
  | "format-mismatch" | "episode-limit-exceeded" | "runtime-limit-exceeded" | "release-year-outside-range"
  | "language-mismatch" | "dub-required-but-unavailable" | "excluded-content-tag" | "availability-not-verified"
  | "availability-unavailable" | "release-status-unreleased" | "release-status-cancelled" | "release-status-unknown" | "format-unknown" | "episode-count-unknown" | "runtime-unknown" | "release-year-unknown" | "audio-language-unknown" | "dub-status-unknown" | "content-tags-unknown";
export interface CandidateEligibilityDecision {
  readonly canonicalId: CanonicalAnimeId;
  readonly outcome: "eligible" | "excluded" | "needs-evidence";
  readonly reasons: readonly EligibilityReasonCode[];
}
export interface RecommendationEligibilityResult {
  readonly eligible: readonly CandidateEligibilityRecord[];
  readonly excluded: readonly CandidateEligibilityDecision[];
  readonly needsEvidence: readonly CandidateEligibilityDecision[];
  readonly decisions: readonly CandidateEligibilityDecision[];
}
const UNKNOWN_EVIDENCE_REASONS = new Set<EligibilityReasonCode>([
  "format-unknown", "episode-count-unknown", "runtime-unknown", "release-year-unknown",
  "audio-language-unknown", "dub-status-unknown", "content-tags-unknown", "availability-not-verified", "release-status-unknown",
]);
const normalise = (value: string) => value.trim().toLocaleLowerCase("en");
const validTime = (value: string) => Number.isFinite(Date.parse(value));
function addUnknown(reasons: EligibilityReasonCode[], reason: EligibilityReasonCode): void {
  if (!reasons.includes(reason)) reasons.push(reason);
}
function validateConstraints(constraints: RecommendationHardConstraints | undefined): void {
  if (!constraints) return;
  if (constraints.releasedOnly !== undefined && typeof constraints.releasedOnly !== "boolean") throw new TypeError("releasedOnly must be a boolean");
  if (constraints.formats && (!constraints.formats.length || new Set(constraints.formats).size !== constraints.formats.length)) throw new TypeError("Format constraints must be non-empty and unique");
  if (constraints.maxEpisodes !== undefined && (!Number.isInteger(constraints.maxEpisodes) || constraints.maxEpisodes < 1)) throw new RangeError("maxEpisodes must be a positive integer");
  if (constraints.maxRuntimeMinutes !== undefined && (!Number.isFinite(constraints.maxRuntimeMinutes) || constraints.maxRuntimeMinutes <= 0)) throw new RangeError("maxRuntimeMinutes must be positive");
  if (constraints.releaseYearFrom !== undefined && (!Number.isInteger(constraints.releaseYearFrom) || constraints.releaseYearFrom < 1900)) throw new RangeError("releaseYearFrom is invalid");
  if (constraints.releaseYearTo !== undefined && (!Number.isInteger(constraints.releaseYearTo) || constraints.releaseYearTo < 1900)) throw new RangeError("releaseYearTo is invalid");
  if (constraints.releaseYearFrom !== undefined && constraints.releaseYearTo !== undefined && constraints.releaseYearFrom > constraints.releaseYearTo) throw new RangeError("Release-year range is inverted");
  if (constraints.languages && (!constraints.languages.length || constraints.languages.some(value => !value.trim()) || new Set(constraints.languages.map(normalise)).size !== constraints.languages.length)) throw new TypeError("Language constraints must be non-empty and unique");
  if (constraints.excludedContentTags && (!constraints.excludedContentTags.length || constraints.excludedContentTags.some(value => !value.trim()))) throw new TypeError("Excluded content tags must be non-empty");
  if (constraints.availability && (!constraints.availability.region.trim() || constraints.availability.verifiedOnly !== true ||
      (constraints.availability.providerIds !== undefined && (!constraints.availability.providerIds.length || constraints.availability.providerIds.some(value => !value.trim()))))) {
    throw new TypeError("Availability constraints require a region, verifiedOnly=true and valid provider IDs");
  }
}
function availabilityFit(
  constraint: NonNullable<RecommendationHardConstraints["availability"]>,
  evidence: readonly CandidateAvailabilityEvidence[] | null,
  now: string,
): "pass" | "fail" | "unknown" {
  if (!evidence) return "unknown";
  const region = normalise(constraint.region);
  const fresh = evidence.filter(item =>
    normalise(item.region) === region && item.source.trim().length > 0 &&
    validTime(item.verifiedAt) && validTime(item.expiresAt) &&
    Date.parse(item.verifiedAt) <= Date.parse(now) && Date.parse(item.expiresAt) > Date.parse(now),
  );
  if (constraint.providerIds?.length) {
    const requested = constraint.providerIds.map(normalise);
    const matching = fresh.filter(item => item.coverage === "provider" && item.providerId !== null && requested.includes(normalise(item.providerId)));
    if (matching.some(item => item.status === "available")) return "pass";
    const unavailableProviders = new Set(matching.filter(item => item.status === "unavailable").map(item => normalise(item.providerId!)));
    return requested.every(provider => unavailableProviders.has(provider)) ? "fail" : "unknown";
  }
  if (fresh.some(item => item.status === "available")) return "pass";
  const regionWide = fresh.filter(item => item.coverage === "region-complete");
  if (regionWide.some(item => item.status === "unavailable")) return "fail";
  return "unknown";
}
function evaluateHardConstraints(
  facts: CandidateEligibilityFacts,
  constraints: RecommendationHardConstraints | undefined,
  now: string,
): EligibilityReasonCode[] {
  if (!constraints) return [];
  const reasons: EligibilityReasonCode[] = [];
  if (constraints.releasedOnly === true) {
    switch (facts.releaseStatus) {
      case "FINISHED":
      case "RELEASING":
      case "HIATUS":
        break;
      case "NOT_YET_RELEASED":
        reasons.push("release-status-unreleased");
        break;
      case "CANCELLED":
        reasons.push("release-status-cancelled");
        break;
      case null:
      case undefined:
      default:
        addUnknown(reasons, "release-status-unknown");
        break;
    }
  }
  if (constraints.formats) {
    if (facts.format === null) addUnknown(reasons, "format-unknown");
    else if (!constraints.formats.includes(facts.format)) reasons.push("format-mismatch");
  }
  if (constraints.maxEpisodes !== undefined) {
    if (facts.episodes === null || !Number.isFinite(facts.episodes) || facts.episodes < 1) addUnknown(reasons, "episode-count-unknown");
    else if (facts.episodes > constraints.maxEpisodes) reasons.push("episode-limit-exceeded");
  }
  if (constraints.maxRuntimeMinutes !== undefined) {
    const runtime = facts.totalRuntimeMinutes ??
      (facts.episodes !== null && facts.episodeDurationMinutes !== null
        ? facts.episodes * facts.episodeDurationMinutes
        : null);
    if (runtime === null || !Number.isFinite(runtime) || runtime <= 0) addUnknown(reasons, "runtime-unknown");
    else if (runtime > constraints.maxRuntimeMinutes) reasons.push("runtime-limit-exceeded");
  }
  if (constraints.releaseYearFrom !== undefined || constraints.releaseYearTo !== undefined) {
    if (facts.releaseYear === null || !Number.isInteger(facts.releaseYear) || facts.releaseYear < 1900) addUnknown(reasons, "release-year-unknown");
    else if ((constraints.releaseYearFrom !== undefined && facts.releaseYear < constraints.releaseYearFrom) ||
      (constraints.releaseYearTo !== undefined && facts.releaseYear > constraints.releaseYearTo)) reasons.push("release-year-outside-range");
  }
  if (constraints.languages) {
    if (facts.audioLanguages === null) addUnknown(reasons, "audio-language-unknown");
    else if (!facts.audioLanguages.some(language => constraints.languages!.map(normalise).includes(normalise(language)))) reasons.push("language-mismatch");
  }
  if (constraints.dubRequired === true) {
    if (facts.hasDub === null) addUnknown(reasons, "dub-status-unknown");
    else if (!facts.hasDub) reasons.push("dub-required-but-unavailable");
  }
  if (constraints.excludedContentTags) {
    if (facts.contentTags === null) addUnknown(reasons, "content-tags-unknown");
    else {
      const excluded = new Set(constraints.excludedContentTags.map(normalise));
      if (facts.contentTags.some(tag => excluded.has(normalise(tag)))) reasons.push("excluded-content-tag");
    }
  }
  if (constraints.availability) {
    const fit = availabilityFit(constraints.availability, facts.availability, now);
    if (fit === "unknown") reasons.push("availability-not-verified");
    if (fit === "fail") reasons.push("availability-unavailable");
  }
  return reasons;
}
function stateReasons(id: CanonicalAnimeId, state: RecommendationEligibilityUserState, now: string): EligibilityReasonCode[] {
  const reasons: EligibilityReasonCode[] = [];
  if (state.blockedIds.includes(id)) reasons.push("explicitly-blocked");
  if (state.hiddenIds.includes(id)) reasons.push("hidden");
  if (state.alreadySeenIds.includes(id)) reasons.push("already-seen");
  if (state.inProgressIds.includes(id)) reasons.push("already-in-progress");
  if (state.deferred.some(item => item.canonicalId === id && Date.parse(item.deferredUntil) > Date.parse(now))) reasons.push("temporarily-deferred");
  return reasons;
}
/**
 * Hard eligibility is intentionally separate from relevance ranking.
 * "Already seen" and "not now" suppress display without becoming dislike evidence.
 * Ordinary explicit dislikes remain ranking evidence; only explicit blocks exclude.
 */
export function filterRecommendationCandidates(input: {
  readonly request: RecommendationRequest;
  readonly candidates: readonly CandidateEligibilityRecord[];
  readonly userState: RecommendationEligibilityUserState;
  readonly now: string;
}): RecommendationEligibilityResult {
  if (!validTime(input.now)) throw new TypeError("Eligibility evaluation requires a valid current timestamp");
  validateConstraints(input.request.hardConstraints);
  for (const item of input.userState.deferred) {
    if (!validTime(item.deferredUntil)) throw new TypeError("Deferred titles require a valid deferredUntil timestamp");
  }
  const deferredIds = input.userState.deferred.map(item => item.canonicalId);
  if (new Set(deferredIds).size !== deferredIds.length) throw new TypeError("Deferred title IDs must be unique");
  const seen = new Set<string>();
  const decisions: CandidateEligibilityDecision[] = [];
  const eligible: CandidateEligibilityRecord[] = [];
  const excluded: CandidateEligibilityDecision[] = [];
  const needsEvidence: CandidateEligibilityDecision[] = [];
  for (const candidate of input.candidates) {
    if (seen.has(candidate.canonicalId)) throw new TypeError("Candidate IDs must be unique before eligibility filtering");
    seen.add(candidate.canonicalId);
    const state = stateReasons(candidate.canonicalId, input.userState, input.now);
    const hard = evaluateHardConstraints(candidate.facts, input.request.hardConstraints, input.now);
    const reasons = [...state, ...hard];
    const outcome = state.length || hard.some(reason => !UNKNOWN_EVIDENCE_REASONS.has(reason))
      ? "excluded"
      : hard.length ? "needs-evidence" : "eligible";
    const decision = { canonicalId: candidate.canonicalId, outcome, reasons } satisfies CandidateEligibilityDecision;
    decisions.push(decision);
    if (outcome === "eligible") eligible.push(candidate);
    else if (outcome === "excluded") excluded.push(decision);
    else needsEvidence.push(decision);
  }
  return { eligible, excluded, needsEvidence, decisions };
}
