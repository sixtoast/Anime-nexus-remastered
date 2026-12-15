import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import { createInterpretedFeatureEvidence, createPreferenceEvidence, type ItemProfile } from "./domain/recommendation.ts";
import {
  buildUserPreferenceProfile,
  buildUserPreferenceProjections,
} from "./user-preference-profile.ts";

const asOf = "2026-12-12T12:00:00.000Z";
const a = createCanonicalAnimeId("01JPROFILE001");
const b = createCanonicalAnimeId("01JPROFILE002");

function profile(id: typeof a): ItemProfile {
  return {
    schemaVersion: 1,
    canonicalId: id,
    facts: [],
    features: [
      createInterpretedFeatureEvidence({
        feature: "romance", dimension: "emotional",
        value: { kind: "scaled", value: 0.9, scale: "0-1" },
        confidence: 0.9, coverage: 0.9, source: "human-annotation",
        sourceRef: `annotation:${id}:romance`, observedAt: asOf, ruleVersion: "test-v1",
      }),
      createInterpretedFeatureEvidence({
        feature: "action-intensity", dimension: "experience",
        value: { kind: "scaled", value: 0.8, scale: "0-1" },
        confidence: 0.9, coverage: 0.9, source: "human-annotation",
        sourceRef: `annotation:${id}:action`, observedAt: asOf, ruleVersion: "test-v1",
      }),
    ],
    relationships: [],
    profileUpdatedAt: asOf,
  };
}

function like(itemId: typeof a, id: string, date = asOf) {
  return createPreferenceEvidence({
    itemId, feature: null, event: "explicit-like",
    strength: 1, confidence: 1, occurredAt: date, sourceEventId: id,
  });
}

describe("canonical user preference profile builder", () => {
  it("assembles stable, recent, session, cluster and coverage projections", () => {
    const old = createPreferenceEvidence({
      itemId: a, feature: "romance", event: "explicit-like",
      strength: 1, confidence: 1, occurredAt: "2026-08-01T12:00:00.000Z",
      sourceEventId: "old-romance",
    });
    const currentA = like(a, "like-a");
    const currentB = like(b, "like-b");
    const result = buildUserPreferenceProfile({
      asOf,
      evidence: [old, currentA, currentB],
      itemProfiles: [profile(a), profile(b)],
    });
    assert.equal(result.stableEvidence.length, 3);
    assert.equal(result.recentEvidence.length, 2);
    assert.equal(result.sessionEvidence.length, 2);
    assert.equal(result.clusters.length, 1);
    assert.equal(result.clusters[0].supportingItemCount, 2);
    assert.ok(result.dimensionCoverage.some((x) => x.feature === "romance"));
  });

  it("excludes future events from all snapshot windows", () => {
    const result = buildUserPreferenceProfile({
      asOf,
      evidence: [like(a, "current"), like(b, "future", "2026-12-13T12:00:00.000Z")],
      itemProfiles: [profile(a), profile(b)],
    });
    assert.equal(result.stableEvidence.length, 1);
    assert.equal(result.recentEvidence.length, 1);
    assert.equal(result.sessionEvidence.length, 1);
    assert.equal(result.clusters.length, 0);
  });

  it("keeps raw event evidence separate from aggregated feature coverage", () => {
    const completion = createPreferenceEvidence({
      itemId: a, feature: "romance", event: "complete",
      strength: 1, confidence: 1, occurredAt: asOf, sourceEventId: "complete-a",
    });
    const result = buildUserPreferenceProfile({
      asOf, evidence: [completion], itemProfiles: [],
    });
    assert.equal(result.stableEvidence.length, 1);
    assert.equal(result.dimensionCoverage.length, 0);
  });

  it("rejects invalid dates and duplicate event identifiers", () => {
    assert.throws(() => buildUserPreferenceProfile({
      asOf: "not-a-date", evidence: [], itemProfiles: [],
    }));
    const event = like(a, "duplicate");
    assert.throws(() => buildUserPreferenceProfile({
      asOf, evidence: [event, event], itemProfiles: [],
    }));
  });

  it("returns the profile and aggregate from one shared evidence projection", () => {
    const evidence = [
      createPreferenceEvidence({
        itemId: a, feature: "romance", event: "explicit-like",
        strength: 1, confidence: 0.9, occurredAt: asOf, sourceEventId: "projection-like",
      }),
      createPreferenceEvidence({
        itemId: b, feature: "romance", event: "explicit-dislike",
        strength: 1, confidence: 1, occurredAt: asOf, sourceEventId: "projection-dislike",
      }),
    ];
    const result = buildUserPreferenceProjections({
      asOf, evidence, itemProfiles: [],
    });
    assert.equal(result.preferences.generatedAt, result.aggregates.generatedAt);
    assert.ok(Math.abs((result.aggregates.stable.features[0]?.balance ?? 0) + 1 / 19) < 1e-12);
    assert.equal(result.preferences.dimensionCoverage[0]?.feature, "romance");
    assert.equal(result.preferences.dimensionCoverage[0]?.evidenceCount, 2);
    assert.deepEqual(
      buildUserPreferenceProfile({ asOf, evidence, itemProfiles: [] }),
      result.preferences,
    );
  });
});
