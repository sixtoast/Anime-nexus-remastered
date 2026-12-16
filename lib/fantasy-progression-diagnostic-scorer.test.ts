import assert from "node:assert/strict";
import testCase from "node:test";
import type { RecommendationRankingEvidence } from "./recommendation-ranking-evidence.ts";
import {
  fantasyProgressionDiagnosticScoringPolicy,
  scoreFantasyProgressionDiagnostic,
} from "./fantasy-progression-diagnostic-scorer.ts";

const base: RecommendationRankingEvidence = {
  schemaVersion: 1,
  task: "for_you",
  candidateId: "nexus:diagnosticcandidate01" as RecommendationRankingEvidence["candidateId"],
  generatedAt: "2026-12-16T12:00:00.000Z",
  preference: {
    clusters: [],
    stable: {} as RecommendationRankingEvidence["preference"]["stable"],
    recent: {} as RecommendationRankingEvidence["preference"]["recent"],
    session: {} as RecommendationRankingEvidence["preference"]["session"],
    abstained: true,
  },
  explicitIntent: [],
  diagnostics: {
    explicitTargetCount: 0,
    matchedExplicitTargetCount: 0,
    unknownExplicitTargetCount: 0,
    candidateFeatureCount: 0,
  },
};

function evidence(overrides: Partial<RecommendationRankingEvidence["explicitIntent"][number]> & {
  feature: RecommendationRankingEvidence["explicitIntent"][number]["feature"];
  fit: number | null;
}): RecommendationRankingEvidence["explicitIntent"][number] {
  return {
    feature: overrides.feature,
    direction: overrides.direction ?? "prefer",
    importance: overrides.importance ?? "strong",
    fit: overrides.fit,
    candidateValue: overrides.candidateValue ?? null,
    candidateConfidence: overrides.candidateConfidence ?? (overrides.fit === null ? null : 0.8),
    candidateCoverage: overrides.candidateCoverage ?? (overrides.fit === null ? 0 : 0.75),
    disagreement: overrides.disagreement ?? null,
    sourceRefs: overrides.sourceRefs ?? (overrides.fit === null ? [] : [`anilist:test:${overrides.feature}`]),
  };
}

testCase("shrinks sparse high fits towards neutral instead of rewarding thin profiles", () => {
  const sparse = scoreFantasyProgressionDiagnostic({
    ...base,
    explicitIntent: [evidence({ feature: "fantasy-setting", fit: 1, candidateValue: 1 })],
  });
  assert.equal(sparse.observedGroupFit, 1);
  assert.equal(sparse.groups.find(group => group.group === "setting")?.features[0].candidateValue, 1);
  assert.ok(sparse.score > 0.5 && sparse.score < 1);
  assert.ok(sparse.evidenceCoverage < 0.2);
  assert.equal(sparse.unknownFeatures.length, 6);
});

testCase("does not let two correlated growth features count as two semantic groups", () => {
  const oneGrowthSignal = scoreFantasyProgressionDiagnostic({
    ...base,
    explicitIntent: [evidence({ feature: "character-growth", fit: 1, candidateValue: 1 })],
  });
  const bothGrowthSignals = scoreFantasyProgressionDiagnostic({
    ...base,
    explicitIntent: [
      evidence({ feature: "character-growth", fit: 1 }),
      evidence({ feature: "skill-progression", fit: 1, candidateValue: 1 }),
    ],
  });
  assert.equal(oneGrowthSignal.observedGroupFit, bothGrowthSignals.observedGroupFit);
  assert.ok(bothGrowthSignals.evidenceCoverage > oneGrowthSignal.evidenceCoverage);
});

testCase("an avoided grimness target uses its already direction-adjusted fit", () => {
  const result = scoreFantasyProgressionDiagnostic({
    ...base,
    explicitIntent: [evidence({
      feature: "grimness-prominence",
      direction: "avoid",
      fit: 0.9,
      candidateValue: 0.1,
    })],
  });
  assert.ok(Math.abs((result.groups.find(group => group.group === "tone")?.fit ?? 0) - 0.9) < 1e-12);
  assert.equal(result.groups.find(group => group.group === "tone")?.features[0].candidateValue, 0.1);
});

testCase("all unknown evidence receives a neutral score and remains listed as unknown", () => {
  const result = scoreFantasyProgressionDiagnostic(base);
  assert.equal(result.score, 0.5);
  assert.equal(result.observedGroupFit, null);
  assert.equal(result.evidenceCoverage, 0);
  assert.equal(result.unknownFeatures.length, 7);
});

testCase("exposes a stable versioned recommendation-service adapter", () => {
  assert.equal(fantasyProgressionDiagnosticScoringPolicy.policyVersion, "fantasy-progression-diagnostic-v1");
  assert.equal(fantasyProgressionDiagnosticScoringPolicy.score({ candidate: {} as never, evidence: base }), 0.5);
});
