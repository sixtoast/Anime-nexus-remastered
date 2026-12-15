import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  appendRecommendationLedgerEvent,
  createEmptyRecommendationEventLedger,
  getEffectiveRecommendationEvents,
  hasRecommendationLearningConsent,
  projectRecommendationLedgerToPreferenceEvidence,
  purgeRecommendationEventLedger,
  type RecommendationConsentEvent,
  type RecommendationImpressionEvent,
  type RecommendationInteractionEvent,
} from "./recommendation-event-ledger.ts";

const itemA = createCanonicalAnimeId("01JLEDGERITEMA");
const itemB = createCanonicalAnimeId("01JLEDGERITEMB");
const t0 = "2026-12-15T10:00:00.000Z";
const t1 = "2026-12-15T10:01:00.000Z";
const t2 = "2026-12-15T10:02:00.000Z";

function consent(action: "granted" | "withdrawn", eventId = `consent-${action}`, occurredAt = t0): RecommendationConsentEvent {
  return {
    schemaVersion: 1, kind: "consent", scope: "recommendation-learning",
    action, policyVersion: "recommendation-learning-v1",
    eventId, occurredAt, recordedAt: occurredAt,
  };
}

function impression(overrides: Partial<RecommendationImpressionEvent> = {}): RecommendationImpressionEvent {
  return {
    schemaVersion: 1, kind: "impression", eventId: "event-impression-1",
    impressionId: "impression-1", recommendationSetId: "set-1",
    requestId: "request-1", itemId: itemA, task: "for_you",
    rank: 2, position: 0, engineVersion: "ranker-v1",
    retrievalSources: ["preference-profile", "item-neighbour"],
    occurredAt: t1, recordedAt: t1, ...overrides,
  };
}

function interaction(overrides: Partial<RecommendationInteractionEvent> = {}): RecommendationInteractionEvent {
  return {
    schemaVersion: 1, kind: "interaction", eventId: "event-like-1",
    action: "like", itemId: itemA, impressionId: "impression-1",
    occurredAt: t2, recordedAt: t2, ...overrides,
  };
}

function consentedLedger() {
  return appendRecommendationLedgerEvent(createEmptyRecommendationEventLedger(), consent("granted"));
}

describe("recommendation event ledger", () => {
  it("requires explicit consent before capturing recommendation learning events", () => {
    assert.throws(() => appendRecommendationLedgerEvent(
      createEmptyRecommendationEventLedger(), impression(),
    ), /consent must be active/);
    assert.equal(hasRecommendationLearningConsent(consentedLedger()), true);
  });

  it("appends immutable events and treats identical event IDs as idempotent", () => {
    const ledger = consentedLedger();
    const withImpression = appendRecommendationLedgerEvent(ledger, impression());
    assert.equal(ledger.events.length, 1);
    assert.equal(withImpression.events.length, 2);
    assert.equal(appendRecommendationLedgerEvent(withImpression, impression()), withImpression);
    assert.throws(() => appendRecommendationLedgerEvent(
      withImpression, impression({ position: 1 }),
    ), /different payload/);
  });

  it("preserves repeated impressions of the same anime as separate exposures", () => {
    const first = impression();
    const second = impression({
      eventId: "event-impression-2",
      impressionId: "impression-2",
      recommendationSetId: "set-2",
      requestId: "request-2",
      occurredAt: t2,
      recordedAt: t2,
    });
    const ledger = appendRecommendationLedgerEvent(
      appendRecommendationLedgerEvent(consentedLedger(), first), second,
    );
    assert.equal(ledger.events.filter(event => event.kind === "impression").length, 2);
  });

  it("links interactions to the exact impression and rejects cross-item links", () => {
    const withImpression = appendRecommendationLedgerEvent(consentedLedger(), impression());
    assert.equal(appendRecommendationLedgerEvent(withImpression, interaction()).events.length, 3);
    assert.throws(() => appendRecommendationLedgerEvent(
      withImpression, interaction({ itemId: itemB }),
    ), /does not match/);
    assert.throws(() => appendRecommendationLedgerEvent(
      withImpression, interaction({ impressionId: "missing" }),
    ), /does not exist/);
  });

  it("withdrawal stops new capture until consent is granted again", () => {
    const withdrawn = appendRecommendationLedgerEvent(
      consentedLedger(), consent("withdrawn", "consent-withdrawn", t1),
    );
    assert.equal(hasRecommendationLearningConsent(withdrawn), false);
    assert.throws(() => appendRecommendationLedgerEvent(
      withdrawn, impression({ occurredAt: t2, recordedAt: t2 }),
    ), /consent must be active/);
    const regranted = appendRecommendationLedgerEvent(
      withdrawn, consent("granted", "consent-regranted", t2),
    );
    assert.equal(hasRecommendationLearningConsent(regranted), true);
  });

  it("projects explicit actions without turning exposure or completion into positive taste", () => {
    const withImpression = appendRecommendationLedgerEvent(consentedLedger(), impression());
    const withOpen = appendRecommendationLedgerEvent(withImpression, interaction({
      eventId: "event-open", action: "open",
    }));
    const withComplete = appendRecommendationLedgerEvent(withOpen, interaction({
      eventId: "event-complete", action: "complete",
    }));
    const withLike = appendRecommendationLedgerEvent(withComplete, interaction({
      eventId: "event-like", action: "like",
    }));
    const evidence = projectRecommendationLedgerToPreferenceEvidence(withLike);
    assert.equal(evidence[0].evidenceClass, "exposure");
    assert.equal(evidence[1].direction, "unknown");
    assert.equal(evidence[2].evidenceClass, "consumption");
    assert.equal(evidence[2].direction, "neutral");
    assert.equal(evidence[3].evidenceClass, "explicit-positive");
    assert.equal(evidence[3].direction, "positive");
  });

  it("rejects duplicate positions and mixed request metadata within one recommendation set", () => {
    const first = appendRecommendationLedgerEvent(consentedLedger(), impression());
    assert.throws(() => appendRecommendationLedgerEvent(first, impression({
      eventId: "event-impression-2", impressionId: "impression-2",
      rank: 3, position: 0,
    })), /positions and pre-optimisation ranks must be unique/);
    assert.throws(() => appendRecommendationLedgerEvent(first, impression({
      eventId: "event-impression-3", impressionId: "impression-3",
      rank: 3, position: 1, requestId: "different-request",
    })), /cannot mix requests/);
  });

  it("preserves unknown pre-optimisation rank instead of inventing one", () => {
    const ledger = appendRecommendationLedgerEvent(consentedLedger(), impression({
      rank: null, position: 0,
    }));
    const saved = ledger.events.find(event => event.kind === "impression");
    assert.equal(saved?.kind === "impression" ? saved.rank : -1, null);
  });

  it("does not project learning evidence after consent is withdrawn", () => {
    const ledger = appendRecommendationLedgerEvent(consentedLedger(), impression());
    const withdrawn = appendRecommendationLedgerEvent(
      ledger, consent("withdrawn", "withdrawn-after-impression", t2),
    );
    assert.deepEqual(projectRecommendationLedgerToPreferenceEvidence(withdrawn), []);
  });

  it("retracting an impression also removes its linked interactions from projections", () => {
    const withImpression = appendRecommendationLedgerEvent(consentedLedger(), impression());
    const withLike = appendRecommendationLedgerEvent(withImpression, interaction());
    const corrected = appendRecommendationLedgerEvent(withLike, {
      schemaVersion: 1, kind: "retraction", eventId: "retract-impression-1",
      targetEventId: "event-impression-1", reason: "user-correction",
      occurredAt: t2, recordedAt: t2,
    });
    assert.equal(getEffectiveRecommendationEvents(corrected).length, 1);
    assert.equal(projectRecommendationLedgerToPreferenceEvidence(corrected).length, 0);
    assert.throws(() => appendRecommendationLedgerEvent(corrected, interaction({
      eventId: "late-linked-like",
    })), /retracted impression/);
  });

  it("supports reason-coded feedback and declared rating scales", () => {
    const base = appendRecommendationLedgerEvent(consentedLedger(), impression());
    const reasoned = appendRecommendationLedgerEvent(base, interaction({
      eventId: "reason-1", action: "reason-feedback",
      reason: "not-enough-romance", feature: "romance",
    }));
    const rated = appendRecommendationLedgerEvent(reasoned, interaction({
      eventId: "rating-1", action: "explicit-rating",
      rating: { value: 8, minimum: 1, maximum: 10 },
    }));
    const evidence = projectRecommendationLedgerToPreferenceEvidence(rated);
    assert.equal(evidence[1].direction, "negative");
    assert.equal(evidence[1].feature, "romance");
    assert.equal(evidence[2].event, "explicit-rating");
    assert.equal(evidence[2].rating?.maximum, 10);
  });

  it("keeps corrections append-only while removing retracted events from projections", () => {
    const withImpression = appendRecommendationLedgerEvent(consentedLedger(), impression());
    const withLike = appendRecommendationLedgerEvent(withImpression, interaction());
    const corrected = appendRecommendationLedgerEvent(withLike, {
      schemaVersion: 1, kind: "retraction", eventId: "retract-like-1",
      targetEventId: "event-like-1", reason: "user-correction",
      occurredAt: t2, recordedAt: t2,
    });
    assert.equal(corrected.events.length, 4);
    assert.equal(getEffectiveRecommendationEvents(corrected).length, 2);
    assert.equal(projectRecommendationLedgerToPreferenceEvidence(corrected).length, 1);
    assert.throws(() => appendRecommendationLedgerEvent(corrected, {
      schemaVersion: 1, kind: "retraction", eventId: "retract-like-2",
      targetEventId: "event-like-1", reason: "undo",
      occurredAt: t2, recordedAt: t2,
    }), /already been retracted/);
  });

  it("rejects invalid progress, timestamps and malformed identifiers", () => {
    const ledger = appendRecommendationLedgerEvent(consentedLedger(), impression());
    assert.throws(() => appendRecommendationLedgerEvent(ledger, interaction({
      eventId: "bad-progress", action: "progress", progressFraction: 1.5,
    })));
    assert.throws(() => appendRecommendationLedgerEvent(ledger, impression({
      eventId: "bad-time", impressionId: "bad-time", occurredAt: "not-a-time",
    })));
    assert.throws(() => appendRecommendationLedgerEvent(ledger, interaction({
      eventId: "bad-id", impressionId: undefined,
      itemId: "not-canonical" as never,
    })));
  });

  it("purges all events and returns a non-identifying erasure receipt", () => {
    const ledger = appendRecommendationLedgerEvent(consentedLedger(), impression());
    const result = purgeRecommendationEventLedger(ledger, t2);
    assert.equal(result.ledger.events.length, 0);
    assert.equal(result.receipt.removedEventCount, 2);
    assert.equal(Object.keys(result.receipt).includes("userId"), false);
  });
});
