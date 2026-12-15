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
import {
  evaluateRecommendationOutcomes,
  evaluateRecommendationOutcomesFromService,
} from "./recommendation-outcome-evaluation.ts";

const itemId = createCanonicalAnimeId("01JOUTCOME00000000000000001");
const t0 = "2026-12-15T10:00:00.000Z";
const t1 = "2026-12-15T10:00:05.000Z";
const t2 = "2026-12-15T10:01:00.000Z";

function consent(action: "granted" | "withdrawn" = "granted", eventId = `consent-${action}`, at = t0) {
  return {
    schemaVersion: 1 as const, kind: "consent" as const, scope: "recommendation-learning" as const,
    eventId, action, policyVersion: "outcome-evaluation-test-v1", occurredAt: at, recordedAt: at,
  };
}

function impression(index: number, overrides: Partial<RecommendationImpressionEvent> = {}): RecommendationImpressionEvent {
  return {
    schemaVersion: 1, kind: "impression", eventId: `impression-event-${index}`,
    impressionId: `impression-${index}`, recommendationSetId: `set-${index}`, requestId: `request-${index}`,
    itemId, task: index % 2 ? "for_you" : "tonight", rank: index + 1, position: index % 4,
    engineVersion: index % 2 ? "engine-v1" : "engine-v2",
    retrievalSources: index % 2 ? ["preference-profile"] : ["lexical", "item-neighbour"],
    occurredAt: t0, recordedAt: t0, ...overrides,
  };
}

function interaction(
  index: number,
  action: RecommendationInteractionEvent["action"],
  overrides: Partial<RecommendationInteractionEvent> = {},
): RecommendationInteractionEvent {
  return {
    schemaVersion: 1, kind: "interaction", eventId: `event-${index}-${action}`, action,
    itemId, impressionId: `impression-${index}`, occurredAt: t1, recordedAt: t1,
    ...overrides,
  };
}

function ledgerWith(...events: Parameters<typeof appendRecommendationLedgerEvent>[1][]): RecommendationEventLedger {
  return events.reduce(appendRecommendationLedgerEvent, createEmptyRecommendationEventLedger());
}

function evaluate(events: Parameters<typeof appendRecommendationLedgerEvent>[1][], minimumExposureCount = 1) {
  return evaluateRecommendationOutcomes({
    attribution: buildRecommendationOutcomeAttribution(ledgerWith(...events)),
    minimumExposureCount,
  });
}

describe("recommendation outcome evaluation", () => {
  it("returns no metrics when consent is inactive", () => {
    const attribution = buildRecommendationOutcomeAttribution(ledgerWith(
      consent(), impression(0), interaction(0, "like"),
      consent("withdrawn", "withdrawn", t2),
    ));
    const report = evaluateRecommendationOutcomes({ attribution });
    assert.equal(report.readiness, "no-consent");
    assert.equal(report.overall, null);
    assert.equal(report.exposureCount, 0);
  });

  it("reports no exposures separately from insufficient observations", () => {
    const empty = evaluateRecommendationOutcomes({
      attribution: buildRecommendationOutcomeAttribution(ledgerWith(consent())),
    });
    assert.equal(empty.readiness, "no-exposures");
    assert.equal(empty.overall, null);
  });

  it("keeps exposure, engagement and explicit preference denominators distinct", () => {
    const report = evaluate([
      consent(), impression(0),
      interaction(0, "open"), interaction(0, "start", { eventId: "start-0", occurredAt: t2, recordedAt: t2 }),
      interaction(0, "complete", { eventId: "complete-0", occurredAt: t2, recordedAt: t2 }),
      interaction(0, "like", { eventId: "like-0", occurredAt: t2, recordedAt: t2 }),
      impression(1),
      interaction(1, "dislike"),
      impression(2),
    ]);
    const metrics = report.overall!;
    assert.equal(metrics.exposureCount, 3);
    assert.equal(metrics.interactionExposureCount, 2);
    assert.equal(metrics.noInteractionExposureCount, 1);
    assert.equal(metrics.openRate, 1 / 3);
    assert.equal(metrics.startRate, 1 / 3);
    assert.equal(metrics.completionAfterStartRate, 1);
    assert.equal(metrics.explicitPreferenceCount, 2);
    assert.equal(metrics.explicitLikeRate, 0.5);
    assert.equal(metrics.explicitDislikeRate, 0.5);
    assert.equal(report.readiness, "descriptive-ready");
  });

  it("withholds rates and reason details below the exposure floor", () => {
    const report = evaluate([
      consent(), impression(0), interaction(0, "drop", { reason: "too-slow" }),
      impression(1),
    ], 3);
    assert.equal(report.readiness, "below-minimum");
    assert.equal(report.overall?.exposureCount, 2);
    assert.equal(report.overall?.dropRate, null);
    assert.deepEqual(report.overall?.reasonCounts, {});
  });

  it("groups descriptively by task, engine, displayed position and retrieval source", () => {
    const report = evaluate([
      consent(),
      impression(0), interaction(0, "open"),
      impression(1), interaction(1, "start", { eventId: "start-1" }),
      impression(2), interaction(2, "save"),
      impression(3), interaction(3, "complete"),
    ]);
    assert.deepEqual(report.byTask.map(group => group.key), ["for_you", "tonight"]);
    assert.deepEqual(report.byEngineVersion.map(group => group.key), ["engine-v1", "engine-v2"]);
    assert.ok(report.byPosition.some(group => group.key === "1"));
    assert.ok(report.byPosition.some(group => group.key === "2-3"));
    assert.ok(report.byRetrievalSource.some(group => group.key === "preference-profile"));
    assert.ok(report.byRetrievalSource.some(group => group.key === "lexical"));
  });

  it("counts explicit ratings without averaging unlike scales", () => {
    const report = evaluate([
      consent(), impression(0),
      interaction(0, "explicit-rating", { rating: { value: 8, minimum: 1, maximum: 10 } }),
      impression(1),
      interaction(1, "explicit-rating", { eventId: "rating-2", rating: { value: 4, minimum: 1, maximum: 5 } }),
    ]);
    assert.equal(report.overall?.explicitRatingCount, 2);
  });

  it("rejects a mismatched impression link and inconsistent counts", () => {
    const attribution = buildRecommendationOutcomeAttribution(ledgerWith(
      consent(), impression(0), interaction(0, "open"),
    ));
    const broken = {
      ...attribution,
      exposures: [{
        ...attribution.exposures[0]!,
        interactions: [{
          ...attribution.exposures[0]!.interactions[0]!,
          event: { ...attribution.exposures[0]!.interactions[0]!.event, impressionId: "elsewhere" },
        }],
      }],
    };
    assert.throws(() => evaluateRecommendationOutcomes({ attribution: broken }), /different impression/);
    assert.throws(() => evaluateRecommendationOutcomes({
      attribution: { ...attribution, interactionCount: 99 },
    }), /interaction count/);
  });

  it("evaluates the exact revision-verified service snapshot", async () => {
    const attribution = buildRecommendationOutcomeAttribution(ledgerWith(
      consent(), impression(0), interaction(0, "open"),
    ));
    const result = await evaluateRecommendationOutcomesFromService({
      reader: { outcomeAttribution: async () => ({ snapshotRevision: 42, attribution }) },
      minimumExposureCount: 1,
    });
    assert.equal(result.snapshotRevision, 42);
    assert.equal(result.status, "evaluated");
    assert.equal(result.report?.exposureCount, 1);
    assert.equal(result.report?.overall?.openRate, 1);
  });

  it("fails closed when the feedback service cannot verify a stable revision", async () => {
    const result = await evaluateRecommendationOutcomesFromService({
      reader: { outcomeAttribution: async () => ({ snapshotRevision: 44, attribution: null }) },
    });
    assert.equal(result.snapshotRevision, 44);
    assert.equal(result.status, "revision-unverified");
    assert.equal(result.report, null);
  });

  it("rejects an invalid revision from the attribution reader", async () => {
    await assert.rejects(() => evaluateRecommendationOutcomesFromService({
      reader: { outcomeAttribution: async () => ({ snapshotRevision: -1, attribution: null }) },
    }), /snapshot revision/);
  });

  it("rejects invalid exposure floors", () => {
    const attribution = buildRecommendationOutcomeAttribution(ledgerWith(consent(), impression(0)));
    assert.throws(() => evaluateRecommendationOutcomes({
      attribution, minimumExposureCount: 0,
    }), /minimumExposureCount/);
  });
});
