import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import {
  createInterpretedFeatureEvidence,
  createPreferenceEvidence,
  type ItemProfile,
} from "./domain/recommendation.ts";
import { buildTasteClusters } from "./preference-clusters.ts";

const timestamp = "2026-12-12T12:00:00.000Z";
const ids = [
  createCanonicalAnimeId("01JCLUSTER01"),
  createCanonicalAnimeId("01JCLUSTER02"),
  createCanonicalAnimeId("01JCLUSTER03"),
  createCanonicalAnimeId("01JCLUSTER04"),
  createCanonicalAnimeId("01JCLUSTER05"),
];

function profile(
  canonicalId: typeof ids[number],
  features: Array<"romance" | "action-intensity" | "humour">,
  confidence = 0.9,
  source: "human-annotation" | "synopsis-rule" = "human-annotation",
): ItemProfile {
  const dimension = (feature: string) =>
    feature === "romance" ? "emotional" :
    feature === "humour" ? "emotional" : "experience";
  return {
    schemaVersion: 1,
    canonicalId,
    facts: [],
    features: features.map((feature, index) => createInterpretedFeatureEvidence({
      feature,
      dimension: dimension(feature) as "emotional" | "experience",
      value: { kind: "scaled", value: 0.8, scale: "0-1" },
      confidence,
      coverage: 0.9,
      source,
      sourceRef: `annotation:${canonicalId}:${index}`,
      observedAt: timestamp,
      ruleVersion: "test-v1",
    })),
    relationships: [],
    profileUpdatedAt: timestamp,
  };
}

function like(
  itemId: typeof ids[number],
  suffix: string,
  event: "explicit-like" | "complete" | "save" | "impression" = "explicit-like",
) {
  return createPreferenceEvidence({
    itemId, feature: null, event,
    strength: 1, confidence: 1, occurredAt: timestamp,
    sourceEventId: `like:${suffix}`,
  });
}

describe("multi-interest taste cluster discovery", () => {
  it("preserves overlapping interests instead of merging through a shared feature", () => {
    const result = buildTasteClusters({
      evidence: [like(ids[0], "1"), like(ids[1], "2"), like(ids[2], "3"), like(ids[3], "4")],
      itemProfiles: [
        profile(ids[0], ["romance", "action-intensity"]),
        profile(ids[1], ["romance", "action-intensity"]),
        profile(ids[2], ["action-intensity", "humour"]),
        profile(ids[3], ["action-intensity", "humour"]),
      ],
    });
    assert.equal(result.clusters.length, 2);
    assert.deepEqual(result.clusters.map((cluster) => cluster.features.map((f) => f.feature).sort()), [
      ["action-intensity", "humour"],
      ["action-intensity", "romance"],
    ]);
    assert.equal(result.clusters[0].supportingItemCount, 2);
    assert.deepEqual(result.clusters[0].supportingEventIds, ["like:3", "like:4"]);
    assert.equal(result.clusters[0].cohesion, 0.5);
    assert.equal(result.diagnostics.abstained, false);
  });

  it("selects the same supporting event when equal-strength likes share a timestamp", () => {
    const result = buildTasteClusters({
      evidence: [
        like(ids[0], "z-tie"),
        like(ids[0], "a-tie"),
        like(ids[1], "support"),
      ],
      itemProfiles: [
        profile(ids[0], ["romance", "action-intensity"]),
        profile(ids[1], ["romance", "action-intensity"]),
      ],
    });
    assert.equal(result.clusters.length, 1);
    assert.deepEqual(result.clusters[0].supportingEventIds, ["like:a-tie", "like:support"]);
  });

  it("abstains when there is only one liked title or insufficient co-occurrence", () => {
    const result = buildTasteClusters({
      evidence: [like(ids[0], "one")],
      itemProfiles: [profile(ids[0], ["romance", "action-intensity"])],
    });
    assert.equal(result.clusters.length, 0);
    assert.equal(result.diagnostics.abstained, true);
  });

  it("does not use completion, impressions or saves as positive taste seeds", () => {
    const result = buildTasteClusters({
      evidence: [
        like(ids[0], "complete", "complete"),
        like(ids[1], "save", "save"),
        like(ids[2], "impression", "impression"),
      ],
      itemProfiles: [
        profile(ids[0], ["romance", "action-intensity"]),
        profile(ids[1], ["romance", "action-intensity"]),
        profile(ids[2], ["romance", "action-intensity"]),
      ],
    });
    assert.equal(result.clusters.length, 0);
    assert.equal(result.diagnostics.positiveLikeItemCount, 0);
  });

  it("excludes contested titles that have both like and negative feedback", () => {
    const result = buildTasteClusters({
      evidence: [
        like(ids[0], "liked"),
        createPreferenceEvidence({
          itemId: ids[0], feature: "romance", event: "explicit-dislike",
          strength: 1, confidence: 1, occurredAt: timestamp, sourceEventId: "dislike:1",
        }),
        like(ids[1], "other"),
      ],
      itemProfiles: [
        profile(ids[0], ["romance", "action-intensity"]),
        profile(ids[1], ["romance", "action-intensity"]),
      ],
    });
    assert.equal(result.clusters.length, 0);
    assert.equal(result.diagnostics.contestedItemCount, 1);
  });

  it("filters low-confidence or low-coverage feature interpretations", () => {
    const result = buildTasteClusters({
      evidence: [like(ids[0], "1"), like(ids[1], "2")],
      itemProfiles: [
        profile(ids[0], ["romance", "action-intensity"], 0.5),
        profile(ids[1], ["romance", "action-intensity"], 0.5),
      ],
    });
    assert.equal(result.clusters.length, 0);
    assert.equal(result.diagnostics.eligibleFeatureCount, 0);
  });

  it("does not cluster features derived only from uncalibrated synopsis heuristics", () => {
    const result = buildTasteClusters({
      evidence: [like(ids[0], "1"), like(ids[1], "2")],
      itemProfiles: [
        profile(ids[0], ["romance", "action-intensity"], 0.95, "synopsis-rule"),
        profile(ids[1], ["romance", "action-intensity"], 0.95, "synopsis-rule"),
      ],
    });
    assert.equal(result.clusters.length, 0);
    assert.equal(result.diagnostics.eligibleFeatureCount, 0);
  });

  it("requires common support across every feature in a multi-feature cluster", () => {
    const result = buildTasteClusters({
      evidence: ids.slice(0, 4).map((id, index) => like(id, String(index))),
      itemProfiles: [
        profile(ids[0], ["romance", "action-intensity", "humour"]),
        profile(ids[1], ["romance", "action-intensity"]),
        profile(ids[2], ["romance", "humour"]),
        profile(ids[3], ["action-intensity", "humour"]),
      ],
    });
    assert.equal(result.clusters.length, 0);
  });

  it("rejects duplicate event IDs and duplicate item profiles", () => {
    const evidence = like(ids[0], "same");
    assert.throws(() => buildTasteClusters({
      evidence: [evidence, evidence],
      itemProfiles: [],
    }));
    assert.throws(() => buildTasteClusters({
      evidence: [evidence],
      itemProfiles: [profile(ids[0], ["romance"]), profile(ids[0], ["romance"])],
    }));
  });
});
