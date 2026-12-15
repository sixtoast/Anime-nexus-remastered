import type { CanonicalAnimeId } from "./domain/anime-identity.ts";
import type { ExplicitRatingValue, RecommendationTask, PreferenceReasonCode } from "./domain/recommendation.ts";
import {
  getEffectiveRecommendationEvents,
  hasRecommendationLearningConsent,
  type RecommendationEventLedger,
  type RecommendationImpressionEvent,
  type RecommendationInteractionEvent,
} from "./recommendation-event-ledger.ts";

export interface RecommendationOutcomeReason {
  readonly action: "drop" | "reason-feedback";
  readonly reason: PreferenceReasonCode;
  readonly feature: RecommendationInteractionEvent["feature"];
  readonly eventId: string;
  readonly occurredAt: string;
}

export interface RecommendationOutcomeSignals {
  readonly opened: boolean;
  readonly saved: boolean;
  readonly started: boolean;
  readonly maximumProgressFraction: number | null;
  readonly completed: boolean;
  readonly rewatched: boolean;
  readonly dropped: boolean;
  /** Null means no explicit like/dislike signal was recorded. */
  readonly explicitPreference: "like" | "dislike" | "mixed" | null;
  /** Ratings retain their declared scales; no threshold is inferred here. */
  readonly explicitRatings: readonly {
    readonly eventId: string;
    readonly occurredAt: string;
    readonly rating: ExplicitRatingValue;
  }[];
  readonly reasons: readonly RecommendationOutcomeReason[];
  readonly notNow: boolean;
  readonly alreadySeen: boolean;
}

export interface RecommendationAttributedExposure {
  readonly impressionId: string;
  readonly eventId: string;
  readonly recommendationSetId: string;
  readonly requestId: string;
  readonly itemId: CanonicalAnimeId;
  readonly task: RecommendationTask;
  readonly rank: number | null;
  readonly position: number;
  readonly engineVersion: string;
  readonly retrievalSources: RecommendationImpressionEvent["retrievalSources"];
  readonly occurredAt: string;
  readonly visibleDurationMs: number | null;
  readonly interactions: readonly {
    readonly event: RecommendationInteractionEvent;
    readonly elapsedMs: number;
  }[];
  readonly timeToFirstInteractionMs: number | null;
  readonly signals: RecommendationOutcomeSignals;
}

export interface RecommendationOutcomeAttribution {
  readonly schemaVersion: 1;
  readonly consent: "active" | "inactive";
  readonly exposureCount: number;
  readonly interactionCount: number;
  readonly exposures: readonly RecommendationAttributedExposure[];
}

/**
 * Joins only interactions linked to a specific impression. Exposure without
 * an interaction remains unlabelled, never a negative preference.
 */
export function buildRecommendationOutcomeAttribution(
  ledger: RecommendationEventLedger,
): RecommendationOutcomeAttribution {
  if (!hasRecommendationLearningConsent(ledger)) {
    return {
      schemaVersion: 1,
      consent: "inactive",
      exposureCount: 0,
      interactionCount: 0,
      exposures: [],
    };
  }

  const effective = getEffectiveRecommendationEvents(ledger);
  const impressions = effective.filter(
    (event): event is RecommendationImpressionEvent => event.kind === "impression",
  );
  const interactions = effective.filter(
    (event): event is RecommendationInteractionEvent => event.kind === "interaction" && Boolean(event.impressionId),
  );
  const interactionsByImpression = new Map<string, RecommendationInteractionEvent[]>();
  for (const interaction of interactions) {
    const impressionId = interaction.impressionId!;
    const linked = interactionsByImpression.get(impressionId) ?? [];
    linked.push(interaction);
    interactionsByImpression.set(impressionId, linked);
  }

  const exposures = impressions.map(impression => {
    const linked = [...(interactionsByImpression.get(impression.impressionId) ?? [])]
      .sort((left, right) =>
        Date.parse(left.occurredAt) - Date.parse(right.occurredAt) ||
        left.eventId.localeCompare(right.eventId),
      );
    const attributed = linked.map(event => ({
      event,
      elapsedMs: Date.parse(event.occurredAt) - Date.parse(impression.occurredAt),
    }));
    const likes = linked.some(event => event.action === "like");
    const dislikes = linked.some(event => event.action === "dislike");
    const progress = linked
      .filter(event => event.action === "progress" && event.progressFraction !== undefined)
      .map(event => event.progressFraction!);
    const ratings = linked.flatMap(event => event.action === "explicit-rating" && event.rating
      ? [{ eventId: event.eventId, occurredAt: event.occurredAt, rating: event.rating }]
      : []);
    const reasons = linked.flatMap(event =>
      (event.action === "drop" || event.action === "reason-feedback") && event.reason
        ? [{
            action: event.action,
            reason: event.reason,
            feature: event.feature ?? null,
            eventId: event.eventId,
            occurredAt: event.occurredAt,
          }]
        : [],
    );

    return {
      impressionId: impression.impressionId,
      eventId: impression.eventId,
      recommendationSetId: impression.recommendationSetId,
      requestId: impression.requestId,
      itemId: impression.itemId,
      task: impression.task,
      rank: impression.rank,
      position: impression.position,
      engineVersion: impression.engineVersion,
      retrievalSources: [...impression.retrievalSources],
      occurredAt: impression.occurredAt,
      visibleDurationMs: impression.visibleDurationMs ?? null,
      interactions: attributed,
      timeToFirstInteractionMs: attributed[0]?.elapsedMs ?? null,
      signals: {
        opened: linked.some(event => event.action === "open"),
        saved: linked.some(event => event.action === "save"),
        started: linked.some(event => event.action === "start"),
        maximumProgressFraction: progress.length ? Math.max(...progress) : null,
        completed: linked.some(event => event.action === "complete"),
        rewatched: linked.some(event => event.action === "rewatch"),
        dropped: linked.some(event => event.action === "drop"),
        explicitPreference: likes && dislikes ? "mixed" : likes ? "like" : dislikes ? "dislike" : null,
        explicitRatings: ratings,
        reasons,
        notNow: linked.some(event => event.action === "not-now"),
        alreadySeen: linked.some(event => event.action === "already-seen"),
      },
    } satisfies RecommendationAttributedExposure;
  }).sort((left, right) =>
    Date.parse(left.occurredAt) - Date.parse(right.occurredAt) ||
    left.position - right.position ||
    left.impressionId.localeCompare(right.impressionId),
  );

  return {
    schemaVersion: 1,
    consent: "active",
    exposureCount: exposures.length,
    interactionCount: exposures.reduce((count, exposure) => count + exposure.interactions.length, 0),
    exposures,
  };
}
