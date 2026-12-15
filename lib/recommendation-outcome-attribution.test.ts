import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  appendRecommendationLedgerEvent,
  createEmptyRecommendationEventLedger,
  type RecommendationEventLedger,
  type RecommendationImpressionEvent,
  type RecommendationInteractionEvent,
} from "./recommendation-event-ledger.ts";
import { buildRecommendationOutcomeAttribution } from "./recommendation-outcome-attribution.ts";

const itemId = createCanonicalAnimeId("01JOUTCOME00000000000000001");
const t0 = "2026-12-15T10:00:00.000Z";
const t1 = "2026-12-15T10:00:05.000Z";
const t2 = "2026-12-15T10:01:00.000Z";

function consent(action: "granted" | "withdrawn" = "granted", eventId = `consent-${action}`, at = t0) {
  return {
    schemaVersion: 1 as const, kind: "consent" as const, scope: "recommendation-learning" as const,
    eventId, action, policyVersion: "outcome-test-v1", occurredAt: at, recordedAt: at,
  };
}

function impression(overrides: Partial<RecommendationImpressionEvent> = {}): RecommendationImpressionEvent {
  return {
    schemaVersion: 1, kind: "impression", eventId: "impression-event",
    impressionId: "impression-1", recommendationSetId: "set-1", requestId: "request-1",
    itemId, task: "for_you", rank: 2, position: 0, engineVersion: "engine-v1",
    retrievalSources: ["preference-profile"], occurredAt: t0, recordedAt: t0,
    ...overrides,
  };
}

function interaction(
  action: RecommendationInteractionEvent["action"],
  overrides: Partial<RecommendationInteractionEvent> = {},
): RecommendationInteractionEvent {
  return {
    schemaVersion: 1, kind: "interaction", eventId: `event-${action}`, action,
    itemId, impressionId: "impression-1", occurredAt: t1, recordedAt: t1,
    ...overrides,
  };
}

function ledgerWith(...events: Parameters<typeof appendRecommendationLedgerEvent>[1][]): RecommendationEventLedger {
  return events.reduce(appendRecommendationLedgerEvent, createEmptyRecommendationEventLedger());
}

describe("recommendation outcome attribution", () => {
  it("joins engagement and explicit feedback to the exact impression", () => {
    const ledger = ledgerWith(
      consent(), impression(), interaction("open"),
      interaction("start", { eventId: "event-start", occurredAt: t2, recordedAt: t2 }),
      interaction("progress", {
        eventId: "event-progress", occurredAt: t2, recordedAt: t2, progressFraction: 0.65,
      }),
      interaction("like", { eventId: "event-like", occurredAt: t2, recordedAt: t2 }),
      interaction("reason-feedback", {
        eventId: "event-reason", occurredAt: t2, recordedAt: t2,
        reason: "not-enough-romance", feature: "romance",
      }),
    );
    const result = buildRecommendationOutcomeAttribution(ledger);
    assert.equal(result.consent, "active");
    assert.equal(result.exposureCount, 1);
    assert.equal(result.interactionCount, 5);
    assert.equal(result.exposures[0]?.timeToFirstInteractionMs, 5_000);
    assert.equal(result.exposures[0]?.signals.opened, true);
    assert.equal(result.exposures[0]?.signals.started, true);
    assert.equal(result.exposures[0]?.signals.maximumProgressFraction, 0.65);
    assert.equal(result.exposures[0]?.signals.explicitPreference, "like");
    assert.equal(result.exposures[0]?.signals.reasons[0]?.reason, "not-enough-romance");
  });

  it("keeps an exposure with no interaction unlabelled, not negative", () => {
    const result = buildRecommendationOutcomeAttribution(ledgerWith(consent(), impression()));
    assert.equal(result.exposureCount, 1);
    assert.equal(result.interactionCount, 0);
    assert.equal(result.exposures[0]?.signals.explicitPreference, null);
    assert.equal(result.exposures[0]?.signals.dropped, false);
    assert.equal(result.exposures[0]?.timeToFirstInteractionMs, null);
    assert.deepEqual(result.exposures[0]?.interactions, []);
  });

  it("does not convert drop, not-now, already-seen or ratings into like/dislike", () => {
    const ledger = ledgerWith(
      consent(), impression(),
      interaction("drop", { reason: "too-slow" }),
      interaction("not-now", { eventId: "event-not-now" }),
      interaction("already-seen", { eventId: "event-already-seen" }),
      interaction("explicit-rating", {
        eventId: "event-rating", rating: { value: 7, minimum: 1, maximum: 10 },
      }),
    );
    const signals = buildRecommendationOutcomeAttribution(ledger).exposures[0]?.signals;
    assert.equal(signals?.dropped, true);
    assert.equal(signals?.notNow, true);
    assert.equal(signals?.alreadySeen, true);
    assert.equal(signals?.explicitPreference, null);
    assert.equal(signals?.explicitRatings[0]?.rating.value, 7);
    assert.equal(signals?.reasons[0]?.reason, "too-slow");
  });

  it("preserves mixed explicit preferences instead of collapsing them", () => {
    const ledger = ledgerWith(
      consent(), impression(), interaction("like"),
      interaction("dislike", { eventId: "event-dislike", occurredAt: t2, recordedAt: t2 }),
    );
    assert.equal(buildRecommendationOutcomeAttribution(ledger).exposures[0]?.signals.explicitPreference, "mixed");
  });

  it("ignores standalone library interactions without an impression link", () => {
    const standalone = interaction("complete", { eventId: "standalone-complete", impressionId: undefined });
    const result = buildRecommendationOutcomeAttribution(ledgerWith(consent(), impression(), standalone));
    assert.equal(result.interactionCount, 0);
    assert.equal(result.exposures[0]?.signals.completed, false);
  });

  it("removes retracted interactions and retracted exposures from attribution", () => {
    const withEvents = ledgerWith(consent(), impression(), interaction("like"));
    const withoutLike = appendRecommendationLedgerEvent(withEvents, {
      schemaVersion: 1, kind: "retraction", eventId: "retract-like",
      targetEventId: "event-like", reason: "user-correction", occurredAt: t2, recordedAt: t2,
    });
    assert.equal(buildRecommendationOutcomeAttribution(withoutLike).exposures[0]?.signals.explicitPreference, null);
    const withoutExposure = appendRecommendationLedgerEvent(withEvents, {
      schemaVersion: 1, kind: "retraction", eventId: "retract-impression",
      targetEventId: "impression-event", reason: "user-correction", occurredAt: t2, recordedAt: t2,
    });
    const removed = buildRecommendationOutcomeAttribution(withoutExposure);
    assert.equal(removed.exposureCount, 0);
    assert.equal(removed.interactionCount, 0);
  });

  it("returns no attribution after learning consent is withdrawn", () => {
    const ledger = ledgerWith(consent(), impression(), interaction("like"),
      consent("withdrawn", "consent-withdrawn", t2));
    const result = buildRecommendationOutcomeAttribution(ledger);
    assert.equal(result.consent, "inactive");
    assert.equal(result.exposureCount, 0);
    assert.deepEqual(result.exposures, []);
  });

  it("orders repeated interactions deterministically and computes maximum progress", () => {
    const ledger = ledgerWith(
      consent(), impression(),
      interaction("progress", {
        eventId: "progress-late", occurredAt: t2, recordedAt: t2, progressFraction: 0.4,
      }),
      interaction("progress", {
        eventId: "progress-early", occurredAt: t1, recordedAt: t1, progressFraction: 0.8,
      }),
    );
    const exposure = buildRecommendationOutcomeAttribution(ledger).exposures[0]!;
    assert.deepEqual(exposure.interactions.map(item => item.event.eventId), ["progress-early", "progress-late"]);
    assert.equal(exposure.signals.maximumProgressFraction, 0.8);
  });
});
