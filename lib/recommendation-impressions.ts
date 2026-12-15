import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { RecommendationImpressionEvent } from "./recommendation-event-ledger.ts";
import { hasRecommendationLearningConsent } from "./recommendation-event-ledger.ts";
import type { RecommendationFeedbackService } from "./recommendation-feedback-service.ts";
import type { RecommendationServiceResult } from "./recommendation-service.ts";

export interface RecommendationImpressionIdentity {
  readonly eventId: string;
  readonly impressionId: string;
}

export interface RecommendationImpressionRecordingResult {
  readonly schemaVersion: 1;
  readonly status: "recorded" | "consent-not-granted" | "no-selected-items";
  readonly recordedCount: number;
  readonly revision: number | null;
  readonly eventIds: readonly string[];
  readonly impressionIds: readonly string[];
}

/** Persist only selected items, atomically, against the consented ledger revision. */
export async function recordRecommendationImpressions(input: {
  readonly recommendation: RecommendationServiceResult;
  readonly feedback: RecommendationFeedbackService;
  readonly recommendationSetId: string;
  readonly engineVersion: string;
  readonly occurredAt: string;
  readonly recordedAt: string;
  readonly identitiesByCandidateId: ReadonlyMap<CanonicalAnimeId, RecommendationImpressionIdentity>;
}): Promise<RecommendationImpressionRecordingResult> {
  const selected = [...input.recommendation.list.selected]
    .sort((left, right) => left.position - right.position);
  if (selected.length === 0) {
    return { schemaVersion: 1, status: "no-selected-items", recordedCount: 0,
      revision: null, eventIds: [], impressionIds: [] };
  }

  const assertTimestamp = (value: string, label: string): void => {
    if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
      throw new TypeError(`${label} must be a canonical ISO timestamp`);
    }
  };
  assertTimestamp(input.occurredAt, "occurredAt");
  assertTimestamp(input.recordedAt, "recordedAt");
  if (!input.recommendationSetId.trim() || input.recommendationSetId.length > 128) {
    throw new TypeError("recommendationSetId must be a non-empty string of at most 128 characters");
  }
  if (!input.engineVersion.trim() || input.engineVersion.length > 64) {
    throw new TypeError("engineVersion must be a non-empty string of at most 64 characters");
  }
  if (selected.some((item, index) => item.position !== index)) {
    throw new TypeError("Selected recommendation positions must be contiguous and zero-based");
  }

  const assessments = new Map(input.recommendation.assessments.map(item =>
    [item.candidateId, item] as const));
  const retrieved = new Map(input.recommendation.retrievalEligibility.retrieval.candidates.map(item =>
    [item.canonicalId, item] as const));
  const eventIds = new Set<string>();
  const impressionIds = new Set<string>();
  const events: RecommendationImpressionEvent[] = selected.map(selection => {
    const assessment = assessments.get(selection.candidateId);
    const candidate = retrieved.get(selection.candidateId);
    const identity = input.identitiesByCandidateId.get(selection.candidateId);
    if (!assessment || !candidate || !identity) {
      throw new TypeError(`Missing recommendation impression evidence or identity for ${selection.candidateId}`);
    }
    if (!identity.eventId.trim() || !identity.impressionId.trim() ||
        identity.eventId.length > 128 || identity.impressionId.length > 128) {
      throw new TypeError("Impression event and impression IDs must be non-empty strings of at most 128 characters");
    }
    if (eventIds.has(identity.eventId) || impressionIds.has(identity.impressionId)) {
      throw new TypeError("Impression event IDs and impression IDs must be unique within the set");
    }
    eventIds.add(identity.eventId);
    impressionIds.add(identity.impressionId);
    return {
      schemaVersion: 1,
      kind: "impression",
      eventId: identity.eventId,
      impressionId: identity.impressionId,
      recommendationSetId: input.recommendationSetId,
      requestId: input.recommendation.request.requestId,
      itemId: selection.candidateId,
      task: input.recommendation.request.task,
      rank: assessment.preOptimisationRank,
      position: selection.position,
      engineVersion: input.engineVersion,
      retrievalSources: [...new Set(candidate.contributions.map(item => item.channel))].sort(),
      occurredAt: input.occurredAt,
      recordedAt: input.recordedAt,
    };
  });

  const snapshot = await input.feedback.snapshot();
  if (!hasRecommendationLearningConsent(snapshot.ledger)) {
    return { schemaVersion: 1, status: "consent-not-granted", recordedCount: 0,
      revision: snapshot.revision, eventIds: [], impressionIds: [] };
  }
  const saved = await input.feedback.recordBatch(events, snapshot.revision);
  return {
    schemaVersion: 1,
    status: "recorded",
    recordedCount: events.length,
    revision: saved.revision,
    eventIds: events.map(event => event.eventId),
    impressionIds: events.map(event => event.impressionId),
  };
}
