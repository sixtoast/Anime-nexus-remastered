import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId, type CanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  createInterpretedFeatureEvidence,
  type ItemProfile,
  type RecommendationRequest,
  type UserPreferenceProfile,
} from "./domain/recommendation.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";
import type { AggregatedPreferenceProfile } from "./recommendation-preferences.ts";
import { retrieveRecommendationCandidates } from "./recommendation-retrieval.ts";

const timestamp = "2026-12-12T12:00:00.000Z";
const ids = [
  createCanonicalAnimeId("01JRETRIEVE001"),
  createCanonicalAnimeId("01JRETRIEVE002"),
  createCanonicalAnimeId("01JRETRIEVE003"),
  createCanonicalAnimeId("01JRETRIEVE004"),
];

function profile(
  id: CanonicalAnimeId,
  title: string,
  synopsis: string,
  features: Array<"romance" | "action-intensity" | "humour">,
  relations: ItemProfile["relationships"] = [],
): ItemProfile {
  return {
    schemaVersion: 1,
    canonicalId: id,
    facts: [
      { field: "title", value: title, source: "test", sourceRef: `title:${id}`, observedAt: timestamp, retrievedAt: timestamp, freshness: "current" },
      { field: "synopsis", value: synopsis, source: "test", sourceRef: `synopsis:${id}`, observedAt: timestamp, retrievedAt: timestamp, freshness: "current" },
    ],
    features: features.map((feature, index) => createInterpretedFeatureEvidence({
      feature,
      dimension: feature === "romance" || feature === "humour" ? "emotional" : "experience",
      value: { kind: "scaled", value: feature === "romance" ? 0.9 : 0.8, scale: "0-1" },
      confidence: 0.9, coverage: 0.9, source: "human-annotation",
      sourceRef: `feature:${id}:${index}`, observedAt: timestamp, ruleVersion: "test-v1",
    })),
    relationships: relations,
    profileUpdatedAt: timestamp,
  };
}

function request(task: RecommendationRequest["task"], extra: Partial<RecommendationRequest> = {}): RecommendationRequest {
  return {
    task, limit: 10, requestId: `request:${task}`, requestedAt: timestamp,
    ...extra,
  };
}

function preferences(): UserPreferenceProfile {
  return {
    schemaVersion: 1, stableEvidence: [], recentEvidence: [], sessionEvidence: [],
    clusters: [{
      id: "romance-interest", label: "Romance",
      features: [{ feature: "romance", direction: "prefer", strength: 0.9, evidenceCount: 2, confidence: 0.9 }],
      supportingItemCount: 2, cohesion: 1, lastActiveAt: timestamp,
    }],
    dimensionCoverage: [], generatedAt: timestamp,
  };
}

function aggregates(): AggregatedPreferenceProfile {
  const window = (name: "stable" | "recent" | "session", features: AggregatedPreferenceProfile["stable"]["features"] = []) => ({
    window: name, asOf: timestamp, features, includedEvidenceCount: features.length, ignoredNonDirectionalCount: 0,
  });
  return {
    schemaVersion: 1, generatedAt: timestamp,
    stable: window("stable"), recent: window("recent"), session: window("session"),
  };
}

describe("multi-channel recommendation candidate retrieval", () => {
  const profilesFixture = [
    profile(ids[0], "Romance Stars", "A romantic comedy about two friends.", ["romance", "humour"]),
    profile(ids[1], "Action Horizon", "A tactical action story among the stars.", ["action-intensity"]),
    profile(ids[2], "Romantic Letters", "A quiet romance about friendship.", ["romance"]),
    profile(ids[3], "Sequel Stars", "A continuation of the first story.", [], [{
      target: ids[0], relation: "sequel", source: "AniList", sourceRef: "relation:sequel",
      confidence: 0.95, observedAt: timestamp, conflict: false,
    }]),
  ];

  it("unions preference and lexical channels, deduplicating IDs with provenance", () => {
    const index = new LocalAnimeIndex(profilesFixture);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("mood", {
        featureTargets: [{ feature: "romance", direction: "prefer", importance: "strong" }],
      }),
      preferences: preferences(),
      aggregates: aggregates(),
      lexicalTerms: ["romance", "friends"],
    });
    assert.ok(result.candidates.length >= 2);
    const romanceCandidate = result.candidates.find((candidate) => candidate.canonicalId === ids[0])!;
    assert.ok(romanceCandidate.channelCount >= 1);
    assert.ok(romanceCandidate.evidenceRefs.length > 0);
    assert.ok(result.diagnostics.channels.some((channel) => channel.channel === "preference-profile"));
    assert.ok(result.diagnostics.channels.some((channel) => channel.channel === "lexical"));
  });

  it("keeps explicit request intent as a separate channel alongside long-term preferences", () => {
    const index = new LocalAnimeIndex(profilesFixture);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("mood", {
        featureTargets: [{ feature: "action-intensity", direction: "prefer", importance: "strong" }],
      }),
      preferences: preferences(),
      aggregates: aggregates(),
    });
    const preference = result.channelCandidates?.find(item => item.channel === "preference-profile")!;
    const explicit = result.channelCandidates?.find(item => item.channel === "explicit-feature-target")!;
    assert.ok(preference.candidateIds.includes(ids[0]));
    assert.deepEqual(explicit.candidateIds, [ids[1]]);
    assert.ok(result.diagnostics.channels.some(item => item.channel === "preference-profile"));
    assert.ok(result.diagnostics.channels.some(item => item.channel === "explicit-feature-target"));
    const actionCandidate = result.candidates.find(item => item.canonicalId === ids[1])!;
    assert.equal(actionCandidate.contributions[0].channel, "explicit-feature-target");
  });

  it("uses item-neighbour and graph retrieval for title similarity tasks", () => {
    const index = new LocalAnimeIndex(profilesFixture);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("similar_to_title", { anchorIds: [ids[0]] }),
      lexicalTerms: [],
    });
    assert.ok(result.candidates.some((candidate) => candidate.canonicalId === ids[2]));
    assert.ok(result.candidates.some((candidate) => candidate.canonicalId === ids[3]));
  });

  it("restricts franchise-next retrieval to franchise relation types", () => {
    const index = new LocalAnimeIndex(profilesFixture);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("franchise_next", { anchorIds: [ids[0]] }),
    });
    assert.deepEqual(result.candidates.map((candidate) => candidate.canonicalId), [ids[3]]);
    assert.equal(result.candidates[0].contributions[0].channel, "relationship-graph");
  });

  it("uses explicit feature targets when no preference snapshot exists", () => {
    const index = new LocalAnimeIndex(profilesFixture);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("mood", {
        featureTargets: [{ feature: "action-intensity", direction: "prefer", importance: "strong" }],
      }),
    });
    assert.deepEqual(result.candidates.map((candidate) => candidate.canonicalId), [ids[1]]);
    assert.equal(result.candidates[0].contributions[0].channel, "explicit-feature-target");
  });

  it("enforces per-channel quotas and global cap without cross-channel score blending", () => {
    const index = new LocalAnimeIndex(profilesFixture);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("mood", { featureTargets: [{ feature: "romance", direction: "prefer", importance: "strong" }] }),
      preferences: preferences(),
      aggregates: aggregates(),
      lexicalTerms: ["romance"],
      policy: {
        maximumCandidates: 1,
        channelQuotas: {
          "preference-profile": 1,
          "explicit-feature-target": 0,
          "item-neighbour": 0,
          lexical: 2,
          "relationship-graph": 0,
        },
      },
    });
    assert.equal(result.candidates.length, 1);
    assert.equal(result.diagnostics.globallyTruncated, true);
    assert.ok(result.candidates[0].retrievalOrder === 0);
  });

  it("retains pre-quota channel candidate IDs and separates quota loss from global admission", () => {
    const index = new LocalAnimeIndex(profilesFixture);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("mood", {
        featureTargets: [{ feature: "romance", direction: "prefer", importance: "strong" }],
      }),
      policy: {
        maximumCandidates: 1,
        channelQuotas: {
          "preference-profile": 0,
          "explicit-feature-target": 1,
          "item-neighbour": 0,
          lexical: 0,
          "relationship-graph": 0,
        },
      },
    });
    const channel = result.channelCandidates?.find(item => item.channel === "explicit-feature-target")!;
    assert.equal(channel.candidateIds.length, 2);
    assert.equal(channel.postQuotaCandidateIds.length, 1);
    assert.equal(channel.sourceTruncated, false);
    const diagnostic = result.diagnostics.channels.find(item => item.channel === "explicit-feature-target")!;
    assert.equal(diagnostic.returnedCount, 2);
    assert.equal(diagnostic.quotaDroppedCount, 1);
    assert.equal(diagnostic.sourceTruncated, false);
  });

  it("excludes query anchors from every retrieval channel and reports the exclusion", () => {
    const index = new LocalAnimeIndex([
      profile(ids[0], "Naruto", "A ninja story.", ["action-intensity"]),
      profile(ids[1], "Naruto Shippuden", "A continuation of the ninja story.", ["action-intensity"]),
    ]);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("similar_to_title", { anchorIds: [ids[0]] }),
      lexicalTerms: ["naruto"],
      policy: {
        maximumCandidates: 20,
        channelQuotas: {
          "preference-profile": 0,
          "explicit-feature-target": 0,
          "item-neighbour": 0,
          lexical: 10,
          "relationship-graph": 0,
        },
      },
    });
    assert.equal(result.candidates.some(item => item.canonicalId === ids[0]), false);
    const lexical = result.channelCandidates?.find(item => item.channel === "lexical")!;
    assert.equal(lexical.candidateIds.includes(ids[0]), false);
    assert.equal(result.diagnostics.channels.find(item => item.channel === "lexical")?.anchorExcludedCount, 1);
  });

  it("marks bounded channel scans and preserves pre-quota IDs for audit", () => {
    const largeProfiles = Array.from({ length: 501 }, (_, index) =>
      profile(
        createCanonicalAnimeId(`01JSCAN${String(index).padStart(6, "0")}`),
        `Romance title ${index}`,
        "A romance story about friends.",
        ["romance"],
      ),
    );
    const index = new LocalAnimeIndex(largeProfiles);
    const result = retrieveRecommendationCandidates({
      index,
      request: request("mood", {
        featureTargets: [{ feature: "romance", direction: "prefer", importance: "strong" }],
      }),
      policy: {
        maximumCandidates: 50,
        channelQuotas: {
          "preference-profile": 0,
          "explicit-feature-target": 100,
          "item-neighbour": 0,
          lexical: 0,
          "relationship-graph": 0,
        },
      },
    });
    const channel = result.channelCandidates?.find(item => item.channel === "explicit-feature-target")!;
    const diagnostic = result.diagnostics.channels.find(item => item.channel === "explicit-feature-target")!;
    assert.equal(channel.candidateIds.length, 500);
    assert.equal(channel.postQuotaCandidateIds.length, 100);
    assert.equal(channel.sourceTruncated, true);
    assert.equal(diagnostic.quotaDroppedCount, 400);
    assert.equal(diagnostic.globalDroppedCount, 50);
    assert.equal(diagnostic.sourceTruncated, true);
    assert.equal(result.candidates.length, 50);
  });

  it("rejects mismatched preference inputs, invalid task anchors and quotas", () => {
    const index = new LocalAnimeIndex(profilesFixture);
    assert.throws(() => retrieveRecommendationCandidates({
      index, request: request("mood"), preferences: preferences(),
    }));
    assert.throws(() => retrieveRecommendationCandidates({
      index, request: request("franchise_next"),
    }));
    assert.throws(() => retrieveRecommendationCandidates({
      index, request: request("mood"),
      policy: {
        maximumCandidates: 1,
        channelQuotas: {
          "preference-profile": -1,
          "explicit-feature-target": 0,
          "item-neighbour": 0,
          lexical: 0,
          "relationship-graph": 0,
        },
      },
    }));

    assert.throws(() => retrieveRecommendationCandidates({
      index, request: request("mood"),
      policy: {
        maximumCandidates: 1,
        channelQuotas: { "preference-profile": 1 },
      } as unknown as import("./recommendation-retrieval.ts").CandidateRetrievalPolicy,
    }), /channelQuotas must define exactly these channels/);

    assert.throws(() => retrieveRecommendationCandidates({
      index, request: request("mood"),
      policy: {
        maximumCandidates: 1,
        channelQuotas: {
          "preference-profile": 0,
          "explicit-feature-target": 0,
          "item-neighbour": 0,
          lexical: 0,
          "relationship-graph": 0,
          unexpected: 0,
        },
      } as unknown as import("./recommendation-retrieval.ts").CandidateRetrievalPolicy,
    }), /channelQuotas must define exactly these channels/);
  });
});
