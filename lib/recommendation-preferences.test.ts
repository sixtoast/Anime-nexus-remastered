import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import { createPreferenceEvidence, type PreferenceEvidence } from "./domain/recommendation.ts";
import { aggregatePreferenceEvidence } from "./recommendation-preferences.ts";

const itemA = createCanonicalAnimeId("01JITEMA9ABC");
const itemB = createCanonicalAnimeId("01JITEMB9ABC");
const asOf = "2026-12-12T12:00:00.000Z";

function event(
  sourceEventId: string,
  itemId: typeof itemA,
  feature: "romance" | "chemistry" | "action-intensity",
  kind: "explicit-like" | "explicit-dislike" | "drop" | "complete" | "impression" | "save" = "explicit-like",
  occurredAt = asOf,
  reason?: "poor-chemistry" | "too-slow",
): PreferenceEvidence {
  return createPreferenceEvidence({
    itemId, feature, event: kind, ...(reason ? { reason } : {}),
    strength: 1, confidence: 1, occurredAt, sourceEventId,
  });
}

describe("preference evidence aggregation", () => {
  it("aggregates positive and negative signals without erasing contradiction", () => {
    const result = aggregatePreferenceEvidence({
      asOf,
      evidence: [
        event("like-a", itemA, "romance", "explicit-like"),
        event("dislike-b", itemB, "romance", "explicit-dislike"),
      ],
    });
    const romance = result.stable.features.find((x) => x.feature === "romance");
    assert.ok(romance);
    assert.equal(romance.positiveSupport, 1);
    assert.equal(romance.negativeSupport, 1);
    assert.equal(romance.balance, 0);
    assert.equal(romance.distinctItemCount, 2);
    assert.deepEqual(romance.sourceEventIds, ["dislike-b", "like-a"]);
  });

  it("does not turn completion, exposure or save intent into directional preference", () => {
    const result = aggregatePreferenceEvidence({
      asOf,
      evidence: [
        event("complete", itemA, "romance", "complete"),
        event("impression", itemA, "romance", "impression"),
        event("save", itemA, "romance", "save"),
      ],
    });
    assert.equal(result.stable.features.length, 0);
    assert.equal(result.stable.ignoredNonDirectionalCount, 3);
  });

  it("requires a reason before a drop contributes negative evidence", () => {
    const result = aggregatePreferenceEvidence({
      asOf,
      evidence: [
        event("drop-unknown", itemA, "romance", "drop"),
        event("drop-reason", itemB, "chemistry", "drop", asOf, "poor-chemistry"),
      ],
    });
    assert.equal(result.stable.features.length, 1);
    assert.equal(result.stable.features[0].feature, "chemistry");
    assert.equal(result.stable.features[0].balance, -1);
  });

  it("separates stable, recent and session windows", () => {
    const result = aggregatePreferenceEvidence({
      asOf,
      evidence: [
        event("old", itemA, "romance", "explicit-like", "2026-08-01T12:00:00.000Z"),
        event("recent", itemB, "chemistry", "explicit-like", "2026-12-10T12:00:00.000Z"),
        event("session", itemA, "action-intensity", "explicit-like", "2026-12-12T11:00:00.000Z"),
      ],
    });
    assert.deepEqual(result.stable.features.map((x) => x.feature), ["action-intensity", "chemistry", "romance"]);
    assert.deepEqual(result.recent.features.map((x) => x.feature), ["action-intensity", "chemistry"]);
    assert.deepEqual(result.session.features.map((x) => x.feature), ["action-intensity"]);
  });

  it("weights evidence confidence without treating it as calibrated preference probability", () => {
    const confident = createPreferenceEvidence({
      itemId: itemA, feature: "romance", event: "explicit-like",
      strength: 1, confidence: 1, occurredAt: asOf, sourceEventId: "confident",
    });
    const uncertain = createPreferenceEvidence({
      itemId: itemB, feature: "romance", event: "explicit-like",
      strength: 1, confidence: 0.25, occurredAt: asOf, sourceEventId: "uncertain",
    });
    const result = aggregatePreferenceEvidence({ asOf, evidence: [confident, uncertain] });
    assert.equal(result.stable.features[0].positiveSupport, 1.25);
    assert.equal(result.stable.features[0].meanEvidenceConfidence, 0.85);
  });

  it("decays older evidence rather than deleting it", () => {
    const result = aggregatePreferenceEvidence({
      asOf,
      evidence: [
        event("fresh", itemA, "romance", "explicit-like", asOf),
        event("aged", itemB, "romance", "explicit-like", "2026-06-15T12:00:00.000Z"),
      ],
    });
    const romance = result.stable.features[0];
    assert.ok(romance.positiveSupport > 1);
    assert.ok(romance.positiveSupport < 2);
    assert.equal(romance.evidenceCount, 2);
  });

  it("keeps explicit rating polarity behind an explicit threshold policy", () => {
    const rating = createPreferenceEvidence({
      itemId: itemA, feature: "romance", event: "explicit-rating",
      rating: { value: 9, minimum: 1, maximum: 10 },
      strength: 1, confidence: 1, occurredAt: asOf, sourceEventId: "rating-high",
    });
    const middle = createPreferenceEvidence({
      itemId: itemB, feature: "romance", event: "explicit-rating",
      rating: { value: 5, minimum: 1, maximum: 10 },
      strength: 1, confidence: 1, occurredAt: asOf, sourceEventId: "rating-middle",
    });
    const result = aggregatePreferenceEvidence({ asOf, evidence: [rating, middle] });
    assert.equal(result.stable.features.length, 1);
    assert.equal(result.stable.features[0].balance, 1);
  });

  it("is idempotency-safe and excludes future-dated evidence", () => {
    const future = event("future", itemA, "romance", "explicit-like", "2026-12-13T12:00:00.000Z");
    const current = event("current", itemB, "chemistry", "explicit-like");
    const result = aggregatePreferenceEvidence({ asOf, evidence: [future, current] });
    assert.deepEqual(result.stable.features.map((x) => x.feature), ["chemistry"]);
    assert.throws(() => aggregatePreferenceEvidence({
      asOf, evidence: [current, current],
    }));
  });

  it("rejects invalid time windows and rating thresholds", () => {
    assert.throws(() => aggregatePreferenceEvidence({
      asOf, evidence: [], policy: {
        stableHalfLifeDays: 0, recentWindowDays: 30, recentHalfLifeDays: 7,
        sessionWindowHours: 6, ratingPositiveThreshold: 0.7, ratingNegativeThreshold: 0.3,
      },
    }));
    assert.throws(() => aggregatePreferenceEvidence({
      asOf, evidence: [], policy: {
        stableHalfLifeDays: 180, recentWindowDays: 30, recentHalfLifeDays: 7,
        sessionWindowHours: 6, ratingPositiveThreshold: 0.3, ratingNegativeThreshold: 0.7,
      },
    }));
    assert.throws(() => aggregatePreferenceEvidence({
      asOf, evidence: [], policy: {
        stableHalfLifeDays: 180, recentWindowDays: 30, recentHalfLifeDays: 7,
        sessionWindowHours: 6, ratingPositiveThreshold: 1, ratingNegativeThreshold: 0.3,
      },
    }));
  });
});
