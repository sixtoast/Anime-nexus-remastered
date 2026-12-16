import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  createInterpretedFeatureEvidence,
  type AnimeRelationshipEvidence,
  type ItemFeatureKey,
  type ItemProfile,
} from "./domain/recommendation.ts";
import {
  optimiseRecommendationList,
  type RecommendationListCandidate,
  type RecommendationListOptimisationPolicy,
} from "./recommendation-list-optimiser.ts";

const generatedAt = "2026-12-15T12:00:00.000Z";

function id(value: string) {
  return createCanonicalAnimeId(value.padEnd(12, "x").slice(0, 12));
}

function profile(
  canonicalId: ReturnType<typeof id>,
  values: Partial<Record<ItemFeatureKey, number>>,
  relationships: readonly AnimeRelationshipEvidence[] = [],
): ItemProfile {
  const features = Object.entries(values).map(([feature, value], index) =>
    createInterpretedFeatureEvidence({
      feature: feature as ItemFeatureKey,
      dimension: feature === "romance" || feature === "humour" || feature === "darkness"
        ? "emotional"
        : feature === "chemistry" || feature === "relationship-progression"
          ? "relationship"
          : "experience",
      value: { kind: "scaled", value: value!, scale: "0-1" },
      confidence: 0.9,
      coverage: 0.9,
      source: "human-annotation",
      sourceRef: `annotation:${canonicalId}:${index}`,
      observedAt: generatedAt,
      ruleVersion: "annotation-v1",
    }),
  );
  return {
    schemaVersion: 1,
    canonicalId,
    facts: [],
    features,
    relationships,
    profileUpdatedAt: generatedAt,
  };
}

function candidate(
  item: ItemProfile,
  relevanceScore: number,
): RecommendationListCandidate {
  return { item, relevanceScore };
}

function policy(
  overrides: Partial<RecommendationListOptimisationPolicy> = {},
): RecommendationListOptimisationPolicy {
  return {
    policyVersion: "list-v1",
    maxItems: 5,
    maxPerFranchise: null,
    diversityWeight: 0.5,
    minimumRelevance: 0,
    relationshipConfidenceThreshold: 0.8,
    minimumComparableFeatures: 1,
    ...overrides,
  };
}

describe("recommendation list optimiser", () => {
  it("uses evidence-aware MMR to diversify after the strongest relevance candidate", () => {
    const romanceAnchor = profile(id("romance-a"), { romance: 0.9, "action-intensity": 0.9 });
    const similar = profile(id("romance-b"), { romance: 0.85, "action-intensity": 0.85 });
    const contrasting = profile(id("action-c"), { romance: 0.1, "action-intensity": 0.1 });

    const result = optimiseRecommendationList({
      candidates: [
        candidate(romanceAnchor, 0.95),
        candidate(similar, 0.9),
        candidate(contrasting, 0.82),
      ],
      policy: policy({ maxItems: 2 }),
    });

    assert.equal(result.selected[0]?.candidateId, romanceAnchor.canonicalId);
    assert.equal(result.selected[1]?.candidateId, contrasting.canonicalId);
    assert.ok((result.selected[1]?.diversityPenalty ?? 0) > 0);
    assert.equal(result.selected[1]?.relevanceScore, 0.82);
  });

  it("enforces franchise caps using only confident, non-conflicting graph relations", () => {
    const a = id("franchise-a");
    const b = id("franchise-b");
    const unrelated = id("standalone-c");
    const first = profile(a, { romance: 0.8 }, [{
      target: b, relation: "sequel", source: "human-annotation",
      sourceRef: "relation:a-b", confidence: 0.95,
      observedAt: generatedAt, conflict: false,
    }]);
    const second = profile(b, { romance: 0.7 }, [{
      target: a, relation: "prequel", source: "human-annotation",
      sourceRef: "relation:b-a", confidence: 0.95,
      observedAt: generatedAt, conflict: false,
    }]);
    const third = profile(unrelated, { romance: 0.2 });

    const result = optimiseRecommendationList({
      candidates: [candidate(first, 0.95), candidate(second, 0.9), candidate(third, 0.8)],
      policy: policy({ maxItems: 2, maxPerFranchise: 1, diversityWeight: 0 }),
    });

    assert.deepEqual(result.selected.map(item => item.candidateId), [a, unrelated]);
    assert.equal(result.diagnostics.franchiseCapRejectedCount, 1);
    assert.equal(result.selected[0]?.franchiseKey, [a, b].sort()[0]);
    assert.equal(result.selected[1]?.franchiseKey, null);
  });

  it("defers candidates with insufficient comparison evidence instead of treating them as diverse", () => {
    const anchor = profile(id("anchor"), { romance: 0.9 });
    const unknown = profile(id("unknown"), {});
    const contrasting = profile(id("contrast"), { romance: 0.1 });
    const result = optimiseRecommendationList({
      candidates: [
        candidate(anchor, 0.9),
        candidate(unknown, 0.8),
        candidate(contrasting, 0.7),
      ],
      policy: policy({ maxItems: 2 }),
    });

    assert.equal(result.selected[1]?.candidateId, contrasting.canonicalId);
    assert.ok(Math.abs((result.selected[1]?.similarityToSelected ?? 0) - 0.2) < 1e-12);
    assert.ok((result.selected[1]?.diversityPenalty ?? 0) > 0);
    assert.ok(Math.abs((result.selected[1]?.selectionScore ?? 0) - 0.6) < 1e-12);
    assert.equal(result.selected.some(item => item.candidateId === unknown.canonicalId), false);
  });

  it("deduplicates canonical IDs deterministically and applies the relevance floor", () => {
    const repeatedId = id("repeated");
    const duplicateLow = profile(repeatedId, { romance: 0.1 });
    const duplicateHigh = profile(repeatedId, { romance: 0.9 });
    const below = profile(id("below-floor"), { romance: 0.8 });
    const kept = profile(id("kept"), { romance: 0.7 });
    const result = optimiseRecommendationList({
      candidates: [
        candidate(duplicateLow, 0.5),
        candidate(duplicateHigh, 0.9),
        candidate(below, 0.2),
        candidate(kept, 0.8),
      ],
      policy: policy({ minimumRelevance: 0.5, diversityWeight: 0 }),
    });

    assert.equal(result.diagnostics.duplicateCandidateCount, 1);
    assert.equal(result.diagnostics.belowMinimumRelevanceCount, 1);
    assert.equal(result.selected[0]?.candidateId, repeatedId);
    assert.equal(result.selected[0]?.relevanceScore, 0.9);
  });

  it("ignores low-confidence, conflicting and shared-universe edges for franchise caps", () => {
    const a = id("edge-a");
    const b = id("edge-b");
    const c = id("edge-c");
    const first = profile(a, {}, [
      {
        target: b, relation: "sequel", source: "provider", sourceRef: "low",
        confidence: 0.2, observedAt: generatedAt, conflict: false,
      },
      {
        target: c, relation: "same-franchise", source: "provider", sourceRef: "conflict",
        confidence: 0.99, observedAt: generatedAt, conflict: true,
      },
    ]);
    const second = profile(b, {});
    const third = profile(c, {});
    const result = optimiseRecommendationList({
      candidates: [candidate(first, 0.9), candidate(second, 0.8), candidate(third, 0.7)],
      policy: policy({ maxItems: 3, maxPerFranchise: 1, diversityWeight: 0 }),
    });
    assert.equal(result.selected.length, 3);
    assert.equal(result.diagnostics.franchiseCapRejectedCount, 0);
  });

  it("uses deterministic canonical-ID tie-breaking and validates policy inputs", () => {
    const a = profile(id("tie-a"), {});
    const b = profile(id("tie-b"), {});
    const result = optimiseRecommendationList({
      candidates: [candidate(b, 0.8), candidate(a, 0.8)],
      policy: policy({ maxItems: 1, diversityWeight: 0 }),
    });
    assert.equal(result.selected[0]?.candidateId, [a.canonicalId, b.canonicalId].sort()[0]);
    assert.throws(() => optimiseRecommendationList({
      candidates: [candidate(a, 0.8)],
      policy: policy({ diversityWeight: 1.2 }),
    }), /diversityWeight/);
  });
});
