import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId, createProviderIdentifier } from "./domain/anime-identity.ts";
import type { AniListBenchmarkSnapshot } from "./anilist-benchmark-snapshot.ts";
import type { RecommendationBenchmarkPrivateSidecar } from "./recommendation-benchmark-packet.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationServiceResult } from "./recommendation-service.ts";
import type { RetrievedRecommendationCandidate } from "./recommendation-retrieval.ts";
import type { RecommendationRankingEvidence } from "./recommendation-ranking-evidence.ts";
import { createFantasyProgressionDiagnosticReport } from "./fantasy-progression-diagnostic-report.ts";
import { scoreFantasyProgressionDiagnostic } from "./fantasy-progression-diagnostic-scorer.ts";

const now = "2026-12-16T12:00:00.000Z";
const ids = [1, 2, 3, 4, 5].map(value => createCanonicalAnimeId(`01JDIAGNOSTIC000${value}`));
const retrieved: RetrievedRecommendationCandidate[] = ids.map((canonicalId, index) => ({
  canonicalId,
  retrievalOrder: index + 1,
  contributions: [{ channel: "explicit-feature-target", evidenceRefs: [`target:${index}`], matchedFeatures: ["fantasy-setting"] }],
  channelCount: 1,
  evidenceRefs: [`target:${index}`],
}));

const listPolicy: RecommendationListOptimisationPolicy = {
  policyVersion: "fantasy-progression-diagnostic-list-v1",
  maxItems: 30,
  maxPerFranchise: 2,
  diversityWeight: 0.12,
  minimumRelevance: 0,
  relationshipConfidenceThreshold: 0.7,
  minimumComparableFeatures: 2,
};
const explanationPolicy: RecommendationExplanationPolicy = {
  policyVersion: "fantasy-progression-diagnostic-explanation-v1",
  minimumFit: 0.55,
  minimumCandidateConfidence: 0.35,
  minimumCandidateCoverage: 0.25,
  minimumPreferenceCoverage: 0,
  horizons: [],
  includeClusters: false,
  includeExplicitIntent: true,
  maxReasons: 8,
};
const eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "fantasy-progression-diagnostic-freshness-v1",
  maxAgeMsByField: {
    releaseStatus: 365 * 86_400_000,
    format: 365 * 86_400_000,
    episodes: 365 * 86_400_000,
    episodeDurationMinutes: 365 * 86_400_000,
    totalRuntimeMinutes: 365 * 86_400_000,
    releaseYear: 365 * 86_400_000,
    audioLanguages: 365 * 86_400_000,
    hasDub: 365 * 86_400_000,
    contentTags: 365 * 86_400_000,
    availability: 365 * 86_400_000,
  },
};

function evidence(candidateId: typeof ids[number], fit: number): RecommendationRankingEvidence {
  return {
    candidateId,
    task: "for-you",
    generatedAt: now,
    candidateFeatureCount: 1,
    explicitIntent: [{
      feature: "fantasy-setting",
      direction: "prefer",
      importance: "strong",
      fit,
      candidateValue: fit,
      candidateConfidence: 0.9,
      candidateCoverage: 0.8,
      disagreement: null,
      sourceRefs: [`item-profile:${candidateId}:fantasy-setting`],
    }],
    preference: {
      abstained: true,
      stable: { evidenceCoverage: 0, features: [] },
      recent: { evidenceCoverage: 0, features: [] },
      session: { evidenceCoverage: 0, features: [] },
      clusters: [],
    },
  } as unknown as RecommendationRankingEvidence;
}

function input(scores = [0.9, 0.1, 0.5]): Parameters<typeof createFantasyProgressionDiagnosticReport>[0] {
  const descriptions = [
    "A party of adventurers embarks on a quest to find a relic. The hero trains to master new skills.",
    "A quiet school story with no quest or party.",
    null,
    null,
    null,
  ];
  const items = ids.map((benchmarkEntityId, index) => ({
    benchmarkEntityId,
    providerIdentifier: createProviderIdentifier("anilist", index + 1),
    description: descriptions[index] ?? null,
    capturedAt: now,
    titles: {
      preferred: `Diagnostic Anime ${index + 1}`,
      english: `English ${index + 1}`,
      romaji: `Romaji ${index + 1}`,
      native: null,
    },
    status: (["FINISHED", "RELEASING", "HIATUS", "NOT_YET_RELEASED", null] as const)[index],
    format: "TV",
    releaseYear: 2024,
  }));
  const snapshot = {
    snapshotId: "anilist-test-snapshot",
    asOfDate: "2026-12-16",
    capturedAt: now,
    items,
  } as unknown as AniListBenchmarkSnapshot;
  const assessments = scores.map((fit, index) => {
    const rankingEvidence = evidence(ids[index]!, fit);
    const relevanceScore = scoreFantasyProgressionDiagnostic(rankingEvidence).score;
    return {
      candidateId: ids[index]!,
      retrievalOrder: index + 1,
      preOptimisationRank: index + 1,
      relevanceScore,
      preferenceMatch: {} as never,
      rankingEvidence,
      explanation: { schemaVersion: 1, policyVersion: explanationPolicy.policyVersion, candidateId: ids[index]!, task: "for-you", generatedAt: now, reasons: [], unknowns: [], caveats: [], diagnostics: { consideredReasonCount: 0, returnedReasonCount: 0, truncatedReasonCount: 0 } },
    };
  });
  const service = {
    schemaVersion: 1,
    request: {
      requestId: "diagnostic-request",
      task: "for-you",
      requestedAt: now,
      limit: 30,
      hardConstraints: { releasedOnly: true },
      featureTargets: [],
    },
    scoringPolicyVersion: "fantasy-progression-diagnostic-v1",
    retrievalEligibility: {
      retrieval: {
        schemaVersion: 1,
        candidates: retrieved,
        channelCandidates: [{ channel: "explicit-feature-target", candidateIds: ids, postQuotaCandidateIds: ids, sourceTruncated: false }],
        diagnostics: { task: "for-you", requestedLimit: 30, maximumCandidates: 300, candidateCount: 5, uniqueCandidateCount: 5, duplicateChannelContributions: 0, globallyTruncated: false, channels: [] },
      },
      eligibleCandidates: retrieved.slice(0, 3),
      excludedCandidates: [{
        candidate: retrieved[3]!,
        decision: { canonicalId: ids[3]!, outcome: "excluded", reasons: ["release-status-unreleased"] },
      }],
      needsEvidenceCandidates: [{
        candidate: retrieved[4]!,
        decision: { canonicalId: ids[4]!, outcome: "needs-evidence", reasons: ["release-status-unknown"] },
      }],
      diagnostics: {
        retrievedCandidateCount: 5,
        eligibleCandidateCount: 3,
        excludedCandidateCount: 1,
        needsEvidenceCandidateCount: 1,
        exclusionReasonCounts: { "release-status-unreleased": 1 },
        unknownEvidenceReasonCounts: {},
        metadataHydration: {},
      },
    },
    assessments,
    list: {
      schemaVersion: 1,
      policyVersion: listPolicy.policyVersion,
      selected: [{
        candidateId: ids[1]!,
        position: 0,
        relevanceScore: assessments[1]!.relevanceScore,
        similarityToSelected: null,
        diversityPenalty: 0,
        selectionScore: assessments[1]!.relevanceScore,
        franchiseKey: null,
      }],
      diagnostics: { inputCandidateCount: 3, uniqueCandidateCount: 3, duplicateCandidateCount: 0, belowMinimumRelevanceCount: 0, franchiseCapRejectedCount: 0, unselectedCandidateCount: 2 },
    },
    diagnostics: { retrievedCount: 5, eligibleCount: 3, excludedCount: 1, needsEvidenceCount: 1, scoredCount: 3, selectedCount: 1, unselectedEligibleCount: 2 },
  } as unknown as RecommendationServiceResult;
  const privateSidecar = {
    schemaVersion: 1,
    benchmarkId: "diagnostic-benchmark",
    catalogueSnapshotId: snapshot.snapshotId,
    randomSeed: "seed",
    provenance: [],
    retrievalAudit: [],
    diagnostics: { catalogueSize: 5, uniquePooledCandidateCount: 5, randomControlCount: 0, sourceCandidateCounts: {} },
  } as unknown as RecommendationBenchmarkPrivateSidecar;
  return {
    benchmarkId: "diagnostic-benchmark",
    createdAt: now,
    queryId: "for-you-fantasy-progression",
    snapshot,
    service,
    privateSidecar,
    listPolicy,
    explanationPolicy,
    eligibilityFreshnessPolicy,
  };
}

describe("fantasy progression private diagnostic report", () => {
  it("separates raw relevance ranking from list-optimised selection", () => {
    const report = createFantasyProgressionDiagnosticReport(input());
    assert.deepEqual(report.ranking.topCandidates.map(item => item.candidateId), [ids[0]!, ids[2]!, ids[1]!]);
    assert.deepEqual(report.ranking.bottomCandidates.map(item => item.candidateId), [ids[0]!, ids[2]!, ids[1]!]);
    assert.equal(report.ranking.topCandidates[0].relevanceScore, report.ranking.topCandidates[0].scoreBreakdown.score);
    assert.ok(report.ranking.allRankedCandidateScores[0].relevanceScore > 0.5);
    assert.equal(report.listOptimisedSelection[0].candidateId, ids[1]!);
    assert.equal(report.listOptimisedSelection[0].title, "Diagnostic Anime 2");
    assert.equal(report.schemaVersion, 2);
    assert.equal(report.reportVersion, "fantasy-progression-diagnostic-report-v2");
    assert.equal(report.synopsisShadowAudit.ruleVersion, "anilist-synopsis-shadow-v1");
    assert.equal(report.synopsisShadowAudit.evaluatedCandidateCount, 3);
    assert.equal(report.synopsisShadowAudit.descriptionsPresent, 2);
    assert.equal(report.synopsisShadowAudit.candidatesWithEvidence, 1);
    assert.equal(report.synopsisShadowAudit.featureCandidateCounts["party-dynamics"], 1);
    assert.equal(report.synopsisShadowAudit.featureCandidateCounts["adventure-structure"], 1);
    assert.equal(report.synopsisShadowAudit.featureCandidateCounts["skill-progression"], 1);
    assert.equal(report.synopsisShadowAudit.matches.length, 1);
    assert.equal(report.synopsisShadowAudit.matches[0].candidateId, ids[0]);
    assert.equal(report.synopsisShadowAudit.matches[0].title, "Diagnostic Anime 1");
    assert.equal(report.synopsisShadowAudit.matches[0].relevanceRank, 1);
    assert.deepEqual(
      report.synopsisShadowAudit.matches[0].evidence.map(entry => entry.feature).sort(),
      ["adventure-structure", "party-dynamics", "skill-progression"].sort(),
    );
    assert.ok(report.ranking.topCandidates[0].synopsisShadowEvidence.some(entry=>entry.feature==="party-dynamics"));
    assert.equal(report.listOptimisedSelection[0].synopsisShadowEvidence.length,0);
  });

  it("includes feature breakdowns, unknowns, eligibility reasons and retrieval provenance", () => {
    const report = createFantasyProgressionDiagnosticReport(input());
    assert.equal(report.ranking.topCandidates[0].scoreBreakdown.policyVersion, "fantasy-progression-diagnostic-v1");
    assert.equal(report.featureMapVersion, "anilist-benchmark-feature-map-v5");
    assert.equal(report.ranking.topCandidates[0].scoreBreakdown.groups[0].features[0].candidateValue, 0.9);
    assert.ok(report.ranking.topCandidates[0].scoreBreakdown.unknownFeatures.includes("humour-prominence"));
    assert.equal(report.eligibility.excludedCandidates[0].reasonCodes[0], "release-status-unreleased");
    assert.equal(report.eligibility.needsEvidenceCandidates[0].reasonCodes[0], "release-status-unknown");
    assert.equal(report.retrievalProvenance.candidateChannelContributions.length, 5);
    assert.equal(report.releaseGate.unknownStatusDisposition, "needs-evidence");
    assert.equal("reviewerPacket" in report, false);
  });

  it("refuses a report unless the released-only hard constraint is active", () => {
    const fixture = input();
    const invalidService = {
      ...fixture.service,
      request: { ...fixture.service.request, hardConstraints: {} },
    } as RecommendationServiceResult;
    assert.throws(() => createFantasyProgressionDiagnosticReport({ ...fixture, service: invalidService }), /released-only/);
  });

  it("rejects a provenance sidecar from another snapshot", () => {
    const fixture = input();
    const invalidSidecar = {
      ...fixture.privateSidecar,
      catalogueSnapshotId: "different-snapshot",
    } as RecommendationBenchmarkPrivateSidecar;
    assert.throws(() => createFantasyProgressionDiagnosticReport({ ...fixture, privateSidecar: invalidSidecar }), /does not match/);
  });
});
