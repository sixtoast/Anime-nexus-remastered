import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  createInterpretedFeatureEvidence,
  type ItemProfile,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import type { AggregatedPreferenceProfile } from "./recommendation-preferences.ts";
import { buildItemFeatureIndex, retrieveByPreferenceFeatures } from "./preference-feature-retrieval.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";

const timestamp = "2026-12-12T12:00:00.000Z";
const ids = [
  createCanonicalAnimeId("01JINDEX0001"),
  createCanonicalAnimeId("01JINDEX0002"),
  createCanonicalAnimeId("01JINDEX0003"),
];

function profile(
  id: typeof ids[number],
  features: Array<{
    feature: "romance" | "action-intensity" | "humour";
    value: number;
    confidence?: number;
    coverage?: number;
  }>,
): ItemProfile {
  return {
    schemaVersion: 1,
    canonicalId: id,
    facts: [],
    features: features.map((item, index) => createInterpretedFeatureEvidence({
      feature: item.feature,
      dimension: item.feature === "romance" || item.feature === "humour" ? "emotional" : "experience",
      value: { kind: "scaled", value: item.value, scale: "0-1" },
      confidence: item.confidence ?? 0.9,
      coverage: item.coverage ?? 0.8,
      source: "human-annotation",
      sourceRef: `source:${index}`,
      observedAt: timestamp,
      ruleVersion: "test-v1",
    })),
    relationships: [],
    profileUpdatedAt: timestamp,
  };
}

function preferences(): UserPreferenceProfile {
  return {
    schemaVersion: 1,
    stableEvidence: [],
    recentEvidence: [],
    sessionEvidence: [],
    clusters: [{
      id: "romance-action",
      label: "Romance + action",
      features: [
        { feature: "romance", direction: "prefer", strength: 0.9, evidenceCount: 2, confidence: 0.9 },
        { feature: "action-intensity", direction: "prefer", strength: 0.7, evidenceCount: 2, confidence: 0.8 },
      ],
      supportingItemCount: 2,
      cohesion: 0.75,
      lastActiveAt: timestamp,
    }],
    dimensionCoverage: [],
    generatedAt: timestamp,
  };
}

function aggregate(): AggregatedPreferenceProfile {
  const window = (name: "stable" | "recent" | "session", features: AggregatedPreferenceProfile["stable"]["features"] = []) => ({
    window: name, asOf: timestamp, features, includedEvidenceCount: features.length, ignoredNonDirectionalCount: 0,
  });
  return {
    schemaVersion: 1, generatedAt: timestamp,
    stable: window("stable", [{ feature: "humour", balance: 0.8, positiveSupport: 2, negativeSupport: 0, evidenceCount: 2, distinctItemCount: 2, meanEvidenceConfidence: 0.9, lastObservedAt: timestamp }]),
    recent: window("recent"),
    session: window("session"),
  };
}

describe("preference feature retrieval", () => {
  it("builds a deterministic inverted index and retrieves the union of preference channels", () => {
    const index = buildItemFeatureIndex({
      profiles: [
        profile(ids[0], [{ feature: "romance", value: 0.9 }, { feature: "action-intensity", value: 0.8 }]),
        profile(ids[1], [{ feature: "humour", value: 0.8 }]),
        profile(ids[2], [{ feature: "romance", value: 0.7 }, { feature: "humour", value: 0.6 }]),
      ],
    });
    const result = retrieveByPreferenceFeatures({
      index, preferences: preferences(), aggregates: aggregate(),
      explicitTargets: [{ feature: "humour", direction: "prefer", importance: "strong" }],
    });
    assert.deepEqual(result.candidates.map((candidate) => candidate.itemId), [ids[0], ids[1], ids[2]].sort());
    assert.deepEqual(result.candidates[0].matchedFeatures, ["action-intensity", "romance"]);
    assert.equal(result.candidates[0].matchedChannelCount, 2);
    assert.ok(result.candidates[0].evidenceRefs.length > 0);
    assert.equal(result.diagnostics.queryFeatureCount, 3);
  });

  it("accepts the shared LocalAnimeIndex directly without building a second index", () => {
    const index = new LocalAnimeIndex([
      profile(ids[0], [{ feature: "romance", value: 0.9 }, { feature: "action-intensity", value: 0.8 }]),
    ]);
    const result = retrieveByPreferenceFeatures({
      index, preferences: preferences(), aggregates: aggregate(),
    });
    assert.equal(result.candidates.length, 1);
    assert.ok(result.candidates[0].evidenceRefs.length > 0);
  });

  it("filters low-confidence, low-coverage and categorical feature observations", () => {
    const categorical: ItemProfile = {
      ...profile(ids[2], []),
      features: [createInterpretedFeatureEvidence({
        feature: "romance", dimension: "emotional",
        value: { kind: "categorical", value: "high" },
        confidence: 1, coverage: 1, source: "human-annotation",
        sourceRef: "categorical", observedAt: timestamp, ruleVersion: "test-v1",
      })],
    };
    const index = buildItemFeatureIndex({
      profiles: [
        profile(ids[0], [{ feature: "romance", value: 0.8, confidence: 0.4 }]),
        profile(ids[1], [{ feature: "romance", value: 0.8, coverage: 0.1 }]),
        categorical,
      ],
    });
    assert.equal(index.diagnostics.postingCount, 0);
    assert.equal(index.diagnostics.skippedFeatureObservationCount, 3);
  });

  it("excludes high-confidence synopsis heuristics from the feature index", () => {
    const heuristic: ItemProfile = {
      ...profile(ids[0], []),
      features: [createInterpretedFeatureEvidence({
        feature: "romance", dimension: "emotional",
        value: { kind: "scaled", value: 0.95, scale: "0-1" },
        confidence: 0.99, coverage: 0.99, source: "synopsis-rule",
        sourceRef: "regex:romance", observedAt: timestamp, ruleVersion: "regex-v1",
      })],
    };
    const index = buildItemFeatureIndex({ profiles: [heuristic] });
    assert.equal(index.diagnostics.postingCount, 0);
    assert.equal(index.diagnostics.skippedFeatureObservationCount, 1);
  });

  it("deduplicates candidate IDs across channels and preserves per-channel attribution", () => {
    const index = buildItemFeatureIndex({
      profiles: [profile(ids[0], [{ feature: "romance", value: 0.9 }, { feature: "humour", value: 0.8 }])],
    });
    const result = retrieveByPreferenceFeatures({
      index, preferences: preferences(), aggregates: aggregate(),
    });
    assert.equal(result.candidates.length, 1);
    assert.equal(result.candidates[0].matchedFeatureCount, 2);
    assert.equal(result.candidates[0].matchedChannelCount, 2);
  });

  it("uses canonical ID order and reports truncation without fabricating ranking", () => {
    const index = buildItemFeatureIndex({
      profiles: ids.map((id) => profile(id, [{ feature: "romance", value: 0.9 }])),
    });
    const result = retrieveByPreferenceFeatures({
      index, preferences: preferences(), aggregates: aggregate(), limit: 2,
    });
    assert.equal(result.candidates.length, 2);
    assert.equal(result.diagnostics.truncated, true);
    assert.deepEqual(result.candidates.map((item) => item.itemId), ids.slice(0, 2).sort());
  });

  it("returns no candidates when there is no positive preference evidence", () => {
    const index = buildItemFeatureIndex({
      profiles: [profile(ids[0], [{ feature: "romance", value: 0.9 }])],
    });
    const empty: UserPreferenceProfile = {
      ...preferences(), clusters: [],
    };
    const result = retrieveByPreferenceFeatures({
      index, preferences: empty,
      aggregates: {
        ...aggregate(),
        stable: { ...aggregate().stable, features: [] },
      },
    });
    assert.equal(result.candidates.length, 0);
    assert.equal(result.diagnostics.queriedChannelCount, 0);
  });

  it("accepts fractional decayed support and validates non-negative window counts", () => {
    const index = buildItemFeatureIndex({
      profiles: [profile(ids[0], [{ feature: "romance", value: 0.9 }])],
    });
    const base = aggregate();
    const result = retrieveByPreferenceFeatures({
      index, preferences: preferences(),
      aggregates: {
        ...base,
        stable: {
          ...base.stable,
          features: [{
            feature: "romance", balance: 0.5, positiveSupport: 0.75,
            negativeSupport: 0.25, evidenceCount: 2, distinctItemCount: 2,
            meanEvidenceConfidence: 0.9, lastObservedAt: timestamp,
          }],
        },
      },
    });
    assert.equal(result.candidates.length, 1);
    assert.throws(() => retrieveByPreferenceFeatures({
      index, preferences: preferences(),
      aggregates: {
        ...base,
        stable: { ...base.stable, includedEvidenceCount: -1 },
      },
    }));
  });

  it("rejects malformed aggregate windows", () => {
    const index = buildItemFeatureIndex({
      profiles: [profile(ids[0], [{ feature: "romance", value: 0.9 }])],
    });
    assert.throws(() => retrieveByPreferenceFeatures({
      index, preferences: preferences(),
      aggregates: {
        ...aggregate(),
        stable: {
          ...aggregate().stable,
          features: [
            { feature: "romance", balance: 0.8, positiveSupport: 1, negativeSupport: 0, evidenceCount: 1, distinctItemCount: 1, meanEvidenceConfidence: 0.9, lastObservedAt: timestamp },
            { feature: "romance", balance: 0.8, positiveSupport: 1, negativeSupport: 0, evidenceCount: 1, distinctItemCount: 1, meanEvidenceConfidence: 0.9, lastObservedAt: timestamp },
          ],
        },
      },
    }));
  });

  it("rejects duplicate item profiles and invalid limits", () => {
    const item = profile(ids[0], [{ feature: "romance", value: 0.9 }]);
    assert.throws(() => buildItemFeatureIndex({ profiles: [item, item] }));
    const index = buildItemFeatureIndex({ profiles: [item] });
    assert.throws(() => retrieveByPreferenceFeatures({
      index, preferences: preferences(), aggregates: aggregate(), limit: 0,
    }));
  });
});
