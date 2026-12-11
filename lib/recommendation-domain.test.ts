import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  classifyPreferenceEvent,
  createInterpretedFeatureEvidence,
  createPreferenceEvidence,
  validateRecommendationRequest,
  validateItemProfile,
  validateUserPreferenceProfile,
} from "./domain/recommendation.ts";

const itemId = createCanonicalAnimeId("01JEXAMPLE9ABC");
const timestamp = "2026-12-12T10:00:00.000Z";

describe("recommendation domain contracts", () => {
  it("keeps feature confidence separate from evidence coverage", () => {
    const feature = createInterpretedFeatureEvidence({
      feature: "chemistry",
      dimension: "relationship",
      value: { kind: "scaled", value: 0.8, scale: "0-1" },
      confidence: 0.9,
      coverage: 0.25,
      source: "synopsis-rule",
      sourceRef: "provider:anilist:123",
      observedAt: timestamp,
      ruleVersion: "chemistry-rules-v1",
    });
    assert.equal(feature.confidence, 0.9);
    assert.equal(feature.coverage, 0.25);
  });

  it("rejects invalid feature confidence, coverage and scaled values", () => {
    const base = {
      feature: "chemistry" as const,
      dimension: "relationship" as const,
      value: { kind: "scaled" as const, value: 0.5, scale: "0-1" as const },
      confidence: 0.8,
      coverage: 0.8,
      source: "synopsis-rule" as const,
      sourceRef: "source:1",
      observedAt: timestamp,
      ruleVersion: "rules-v1",
    };
    assert.throws(() => createInterpretedFeatureEvidence({ ...base, confidence: 1.1 }));
    assert.throws(() => createInterpretedFeatureEvidence({ ...base, coverage: -0.1 }));
    assert.throws(() => createInterpretedFeatureEvidence({
      ...base, feature: "romance", dimension: "narrative",
    }));
    assert.throws(() => createInterpretedFeatureEvidence({
      ...base, value: { kind: "scaled", value: 1.2, scale: "0-1" },
    }));
  });

  it("stores explicit ratings with their declared scale without guessing polarity", () => {
    const rating = createPreferenceEvidence({
      itemId, feature: null, event: "explicit-rating",
      rating: { value: 7, minimum: 1, maximum: 10 },
      strength: 1, confidence: 1, occurredAt: timestamp,
      sourceEventId: "rating-1",
    });
    assert.equal(rating.evidenceClass, "explicit-rating");
    assert.equal(rating.direction, "unknown");
    assert.throws(() => createPreferenceEvidence({
      itemId, feature: null, event: "explicit-rating",
      rating: { value: 11, minimum: 1, maximum: 10 },
      strength: 1, confidence: 1, occurredAt: timestamp,
      sourceEventId: "rating-2",
    }));
  });

  it("does not treat impressions, opens or completion as satisfaction", () => {
    assert.deepEqual(classifyPreferenceEvent({ event: "impression" }), {
      evidenceClass: "exposure", direction: "unknown",
    });
    assert.deepEqual(classifyPreferenceEvent({ event: "open" }), {
      evidenceClass: "exposure", direction: "unknown",
    });
    assert.deepEqual(classifyPreferenceEvent({ event: "complete" }), {
      evidenceClass: "consumption", direction: "neutral",
    });
  });

  it("does not infer dislike from an unexplained drop", () => {
    assert.deepEqual(classifyPreferenceEvent({ event: "drop" }), {
      evidenceClass: "unknown", direction: "unknown",
    });
    assert.deepEqual(classifyPreferenceEvent({
      event: "drop", reason: "too-slow",
    }), {
      evidenceClass: "reasoned-negative", direction: "negative",
    });
  });

  it("treats save as weak intent and not-now as temporary suppression", () => {
    assert.deepEqual(classifyPreferenceEvent({ event: "save" }), {
      evidenceClass: "intent", direction: "neutral",
    });
    assert.deepEqual(classifyPreferenceEvent({ event: "not-now" }), {
      evidenceClass: "temporary-suppression", direction: "unknown",
    });
  });

  it("rejects a preference direction that contradicts the source event", () => {
    assert.throws(() => createPreferenceEvidence({
      itemId, feature: "romance", event: "complete",
      direction: "positive", strength: 1, confidence: 1,
      occurredAt: timestamp, sourceEventId: "event-1",
    }));
    const evidence = createPreferenceEvidence({
      itemId, feature: "chemistry", event: "drop", reason: "poor-chemistry",
      strength: 0.8, confidence: 0.9,
      occurredAt: timestamp, sourceEventId: "event-2",
    });
    assert.equal(evidence.direction, "negative");
    assert.equal(evidence.evidenceClass, "reasoned-negative");
  });

  it("requires anchors for title similarity and because-you-liked tasks", () => {
    const base = {
      requestId: "request-1", requestedAt: timestamp, limit: 20,
    };
    assert.throws(() => validateRecommendationRequest({
      ...base, task: "similar_to_title",
    }));
    assert.throws(() => validateRecommendationRequest({
      ...base, task: "because_you_liked",
    }));
    assert.equal(validateRecommendationRequest({
      ...base, task: "similar_to_title", anchorIds: [itemId],
    }).task, "similar_to_title");
  });

  it("validates hard constraints rather than silently softening them", () => {
    const base = {
      requestId: "request-1", requestedAt: timestamp, limit: 20,
      task: "tonight" as const,
    };
    assert.throws(() => validateRecommendationRequest({
      ...base, hardConstraints: { maxEpisodes: 0 },
    }));
    assert.throws(() => validateRecommendationRequest({
      ...base, hardConstraints: { releaseYearFrom: 2025, releaseYearTo: 2010 },
    }));
    assert.throws(() => validateRecommendationRequest({
      ...base, limit: 101,
    }));
  });
});


describe("recommendation profile invariants", () => {
  it("validates item profile provenance and rejects self-relationships", () => {
    const profile = {
      schemaVersion: 1 as const,
      canonicalId: itemId,
      facts: [{
        field: "format", value: "TV", source: "AniList",
        sourceRef: "anilist:123", observedAt: timestamp,
        retrievedAt: timestamp, freshness: "current" as const,
      }],
      features: [{
        feature: "chemistry" as const,
        dimension: "relationship" as const,
        value: { kind: "scaled" as const, value: 0.7, scale: "0-1" as const },
        confidence: 0.9, coverage: 0.8, source: "human-annotation" as const,
        sourceRef: "annotation:1", observedAt: timestamp, ruleVersion: "manual-v1",
      }],
      relationships: [],
      profileUpdatedAt: timestamp,
    };
    assert.equal(validateItemProfile(profile).canonicalId, itemId);
    assert.throws(() => validateItemProfile({
      ...profile,
      relationships: [{
        target: itemId, relation: "same-franchise" as const,
        source: "AniList", sourceRef: "relation:1", confidence: 1,
        observedAt: timestamp, conflict: false,
      }],
    }));
    assert.throws(() => validateItemProfile({
      ...profile, features: [...profile.features, profile.features[0]],
    }));
  });

  it("validates preference evidence semantics and allows overlapping time snapshots", () => {
    const evidence = createPreferenceEvidence({
      itemId, feature: "romance", event: "explicit-like",
      strength: 1, confidence: 1, occurredAt: timestamp, sourceEventId: "like-1",
    });
    const profile = {
      schemaVersion: 1 as const,
      stableEvidence: [evidence],
      recentEvidence: [evidence],
      sessionEvidence: [evidence],
      clusters: [{
        id: "cluster-romance", label: "Romance",
        features: [{
          feature: "romance" as const, direction: "prefer" as const,
          strength: 1, evidenceCount: 1, confidence: 1,
        }],
        supportingItemCount: 2, cohesion: 1,
        lastActiveAt: timestamp,
      }],
      dimensionCoverage: [{
        feature: "romance" as const, evidenceCount: 1,
        confidence: 1, lastObservedAt: timestamp,
      }],
      generatedAt: timestamp,
    };
    assert.equal(validateUserPreferenceProfile(profile).clusters.length, 1);
    assert.throws(() => validateUserPreferenceProfile({
      ...profile, stableEvidence: [evidence, evidence],
    }));
    assert.throws(() => validateUserPreferenceProfile({
      ...profile, clusters: [profile.clusters[0], profile.clusters[0]],
    }));
  });
});
