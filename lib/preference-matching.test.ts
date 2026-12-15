import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  createInterpretedFeatureEvidence,
  type ItemProfile,
  type PreferenceCluster,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import type { AggregatedPreferenceProfile } from "./recommendation-preferences.ts";
import { matchCandidateToPreferences, summariseCandidateFeatures } from "./preference-matching.ts";

const timestamp = "2026-12-12T12:00:00.000Z";
const id = createCanonicalAnimeId("01JMATCHCANDIDATE");

function itemProfile(
  features: Array<{
    feature: "romance" | "action-intensity" | "humour";
    value: number;
    confidence?: number;
    coverage?: number;
    sourceRef?: string;
  }>,
): ItemProfile {
  return {
    schemaVersion: 1,
    canonicalId: id,
    facts: [],
    features: features.map((item, index) => createInterpretedFeatureEvidence({
      feature: item.feature,
      dimension: item.feature === "romance" ? "emotional" :
        item.feature === "humour" ? "emotional" : "experience",
      value: { kind: "scaled", value: item.value, scale: "0-1" },
      confidence: item.confidence ?? 0.9,
      coverage: item.coverage ?? 0.8,
      source: "human-annotation",
      sourceRef: item.sourceRef ?? `candidate:${index}`,
      observedAt: timestamp,
      ruleVersion: "test-v1",
    })),
    relationships: [],
    profileUpdatedAt: timestamp,
  };
}

function cluster(
  id: string,
  feature: "romance" | "action-intensity",
  strength: number,
): PreferenceCluster {
  return {
    id,
    label: id,
    features: [{
      feature,
      direction: "prefer",
      strength,
      evidenceCount: 3,
      confidence: 0.9,
    }],
    supportingItemCount: 3,
    supportingEventIds: [`${id}:like-1`, `${id}:like-2`, `${id}:like-3`],
    cohesion: 1,
    lastActiveAt: timestamp,
  };
}

function preferenceProfile(clusters: PreferenceCluster[]): UserPreferenceProfile {
  return {
    schemaVersion: 1,
    stableEvidence: [],
    recentEvidence: [],
    sessionEvidence: [],
    clusters,
    dimensionCoverage: [],
    generatedAt: timestamp,
  };
}

function aggregates(input?: {
  stable?: AggregatedPreferenceProfile["stable"]["features"];
  recent?: AggregatedPreferenceProfile["recent"]["features"];
  session?: AggregatedPreferenceProfile["session"]["features"];
}): AggregatedPreferenceProfile {
  const window = (
    name: "stable" | "recent" | "session",
    features: AggregatedPreferenceProfile["stable"]["features"] = [],
  ) => ({
    window: name,
    asOf: timestamp,
    features,
    includedEvidenceCount: features.reduce((sum, item) => sum + item.evidenceCount, 0),
    ignoredNonDirectionalCount: 0,
  });
  return {
    schemaVersion: 1,
    generatedAt: timestamp,
    stable: window("stable", input?.stable),
    recent: window("recent", input?.recent),
    session: window("session", input?.session),
  };
}

describe("candidate-to-preference matching", () => {
  it("scores each overlapping interest independently without blending them", () => {
    const result = matchCandidateToPreferences({
      candidate: itemProfile([
        { feature: "romance", value: 0.9 },
        { feature: "action-intensity", value: 0.2 },
      ]),
      preferences: preferenceProfile([
        cluster("romance-cluster", "romance", 0.9),
        cluster("action-cluster", "action-intensity", 0.9),
      ]),
      aggregates: aggregates(),
    });
    assert.equal(result.clusters.length, 2);
    assert.equal(result.clusters[0].fit, 1);
    assert.deepEqual(result.clusters[0].features[0].preferenceSourceEventIds, [
      "romance-cluster:like-1", "romance-cluster:like-2", "romance-cluster:like-3",
    ]);
    assert.ok(Math.abs(result.clusters[1].fit! - 0.3) < 1e-9);
    assert.equal(result.abstained, false);
  });

  it("keeps relevance, candidate coverage and confidence as separate outputs", () => {
    const result = matchCandidateToPreferences({
      candidate: itemProfile([{ feature: "romance", value: 0.8, confidence: 0.5, coverage: 0.25 }]),
      preferences: preferenceProfile([cluster("romance", "romance", 0.8), cluster("action", "action-intensity", 0.8)]),
      aggregates: aggregates(),
    });
    assert.equal(result.clusters[0].fit, 1);
    assert.equal(result.clusters[0].evidenceCoverage, 0.25);
    assert.equal(result.clusters[0].candidateEvidenceConfidence, 0.5);
    assert.equal(result.clusters[0].matchedFeatureCount, 1);
    assert.equal(result.clusters[0].expectedFeatureCount, 1);
  });

  it("abstains when candidate evidence is missing or categorical", () => {
    const categorical = itemProfile([]);
    const result = matchCandidateToPreferences({
      candidate: categorical,
      preferences: preferenceProfile([cluster("romance", "romance", 0.8)]),
      aggregates: aggregates(),
    });
    assert.equal(result.clusters[0].fit, null);
    assert.equal(result.abstained, true);
  });

  it("deduplicates repeated source references before reporting candidate disagreement", () => {
    const candidate: ItemProfile = {
      ...itemProfile([]),
      features: [
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.1, scale: "0-1" },
          confidence: 0.9, coverage: 0.8, source: "human-annotation",
          sourceRef: "same-source:romance", observedAt: timestamp, ruleVersion: "old-v1",
        }),
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.9, scale: "0-1" },
          confidence: 0.9, coverage: 0.8, source: "human-annotation",
          sourceRef: "same-source:romance", observedAt: "2026-12-13T12:00:00.000Z", ruleVersion: "new-v1",
        }),
      ],
      profileUpdatedAt: "2026-12-13T12:00:00.000Z",
    };
    const summary = summariseCandidateFeatures(candidate).get("romance")!;
    assert.equal(summary.value, 0.9);
    assert.equal(summary.observationCount, 1);
    assert.equal(summary.disagreement, 0);
  });

  it("does not use uncalibrated synopsis heuristics as candidate match evidence", () => {
    const heuristic: ItemProfile = {
      ...itemProfile([{ feature: "romance", value: 0.9 }]),
      features: [createInterpretedFeatureEvidence({
        feature: "romance", dimension: "emotional",
        value: { kind: "scaled", value: 0.95, scale: "0-1" },
        confidence: 0.99, coverage: 0.99, source: "synopsis-rule",
        sourceRef: "regex:romance", observedAt: timestamp, ruleVersion: "regex-v1",
      })],
    };
    assert.equal(summariseCandidateFeatures(heuristic).size, 0);
  });

  it("does not treat source count as corroboration and reports disagreement", () => {
    const candidate = itemProfile([
      { feature: "romance", value: 0.1, sourceRef: "provider:1" },
      { feature: "romance", value: 0.9, sourceRef: "human:1" },
    ]);
    const summary = summariseCandidateFeatures(candidate).get("romance")!;
    assert.equal(summary.observationCount, 2);
    assert.ok(Math.abs(summary.value - 0.5) < 1e-9);
    assert.equal(summary.coverage, 0.8);
    assert.ok(summary.disagreement > 0.39);
  });

  it("keeps stable, recent and session matches independent", () => {
    const result = matchCandidateToPreferences({
      candidate: itemProfile([{ feature: "romance", value: 0.9 }]),
      preferences: preferenceProfile([]),
      aggregates: aggregates({
        stable: [{ feature: "romance", balance: 1, positiveSupport: 2, negativeSupport: 0, evidenceCount: 2, distinctItemCount: 2, meanEvidenceConfidence: 0.9, lastObservedAt: timestamp }],
        recent: [{ feature: "romance", balance: -1, positiveSupport: 0, negativeSupport: 2, evidenceCount: 2, distinctItemCount: 2, meanEvidenceConfidence: 0.8, lastObservedAt: timestamp }],
        session: [],
      }),
    });
    assert.equal(result.stable.fit, 0.9);
    assert.ok(Math.abs(result.recent.fit! - 0.1) < 1e-9);
    assert.equal(result.session.fit, null);
  });

  it("rejects malformed aggregate windows rather than scoring them", () => {
    assert.throws(() => matchCandidateToPreferences({
      candidate: itemProfile([{ feature: "romance", value: 0.9 }]),
      preferences: preferenceProfile([]),
      aggregates: {
        ...aggregates(),
        stable: {
          ...aggregates().stable,
          features: [
            { feature: "romance", balance: 0.5, positiveSupport: 1, negativeSupport: 0, evidenceCount: 1, distinctItemCount: 1, meanEvidenceConfidence: 0.9, lastObservedAt: timestamp },
            { feature: "romance", balance: 0.5, positiveSupport: 1, negativeSupport: 0, evidenceCount: 1, distinctItemCount: 1, meanEvidenceConfidence: 0.9, lastObservedAt: timestamp },
          ],
        },
      },
    }));
  });

  it("carries candidate source references and preference event IDs into match evidence", () => {
    const candidate = itemProfile([{
      feature: "romance", value: 0.9, sourceRef: "human-review:romance",
    }]);
    const result = matchCandidateToPreferences({
      candidate,
      preferences: preferenceProfile([]),
      aggregates: aggregates({
        stable: [{
          feature: "romance", balance: 1, positiveSupport: 1,
          negativeSupport: 0, evidenceCount: 1, distinctItemCount: 1,
          meanEvidenceConfidence: 0.9, lastObservedAt: timestamp,
          sourceEventIds: ["like-event-1", "like-event-2"],
        }],
      }),
    });
    assert.deepEqual(result.stable.features[0]?.candidateSourceRefs, ["human-review:romance"]);
    assert.deepEqual(result.stable.features[0]?.preferenceSourceEventIds, [
      "like-event-1", "like-event-2",
    ]);
  });

  it("accepts fractional decayed support values from evidence aggregation", () => {
    const result = matchCandidateToPreferences({
      candidate: itemProfile([{ feature: "romance", value: 0.9 }]),
      preferences: preferenceProfile([]),
      aggregates: aggregates({
        stable: [{
          feature: "romance", balance: 0.5,
          positiveSupport: 0.75, negativeSupport: 0.25,
          evidenceCount: 2, distinctItemCount: 2,
          meanEvidenceConfidence: 0.9, lastObservedAt: timestamp,
        }],
      }),
    });
    assert.ok(result.stable.fit !== null);
  });

  it("does not create a fit for zero directional support", () => {
    const result = matchCandidateToPreferences({
      candidate: itemProfile([{ feature: "romance", value: 0.9 }]),
      preferences: preferenceProfile([]),
      aggregates: aggregates({
        stable: [{ feature: "romance", balance: 0, positiveSupport: 1, negativeSupport: 1, evidenceCount: 2, distinctItemCount: 2, meanEvidenceConfidence: 0.9, lastObservedAt: timestamp }],
      }),
    });
    assert.equal(result.stable.fit, null);
    assert.equal(result.abstained, true);
  });
});
