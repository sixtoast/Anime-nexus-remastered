import type { AniListBenchmarkSnapshot } from "./anilist-benchmark-snapshot.ts";
import { ANILIST_BENCHMARK_FEATURE_MAP_VERSION } from "./anilist-benchmark-profiles.ts";
import type { RecommendationBenchmarkPrivateSidecar } from "./recommendation-benchmark-packet.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationServiceResult } from "./recommendation-service.ts";
import type { CandidateEligibilityDisposition } from "./recommendation-retrieval-eligibility.ts";
import { scoreFantasyProgressionDiagnostic } from "./fantasy-progression-diagnostic-scorer.ts";
import { ANILIST_SYNOPSIS_SHADOW_RULE_VERSION, extractAniListSynopsisShadowEvidence } from "./anilist-synopsis-shadow.ts";

const SYNOPSIS_SHADOW_FEATURES = [
  "party-dynamics",
  "adventure-structure",
  "skill-progression",
  "character-growth",
  "humour-prominence",
] as const;

export interface FantasyProgressionDiagnosticReportInput {
  readonly benchmarkId: string;
  readonly createdAt: string;
  readonly queryId: string;
  readonly snapshot: AniListBenchmarkSnapshot;
  readonly service: RecommendationServiceResult;
  readonly privateSidecar: RecommendationBenchmarkPrivateSidecar;
  readonly listPolicy: RecommendationListOptimisationPolicy;
  readonly explanationPolicy: RecommendationExplanationPolicy;
  readonly eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy;
}

function titleFor(item: AniListBenchmarkSnapshot["items"][number]): string | null {
  return item.titles.preferred ?? item.titles.english ?? item.titles.romaji ?? item.titles.native;
}

/**
 * Build a private, deterministic report from the experimental scorer output.
 * It intentionally remains separate from reviewer packets and public manifests.
 */
export function createFantasyProgressionDiagnosticReport(
  input: FantasyProgressionDiagnosticReportInput,
) {
  const { service, snapshot } = input;
  if (input.queryId !== "for-you-fantasy-progression") {
    throw new TypeError("Fantasy progression diagnostics require the for-you-fantasy-progression query");
  }
  if (service.request.hardConstraints?.releasedOnly !== true) {
    throw new TypeError("Fantasy progression diagnostics require the released-only hard constraint");
  }
  if (service.scoringPolicyVersion !== "fantasy-progression-diagnostic-v1") {
    throw new TypeError("Unexpected scoring policy for fantasy progression diagnostics");
  }
  if (service.list.policyVersion !== input.listPolicy.policyVersion) {
    throw new TypeError("List optimisation policy does not match the diagnostic report policy");
  }
  if (service.assessments.some(assessment => assessment.explanation.policyVersion !== input.explanationPolicy.policyVersion)) {
    throw new TypeError("Explanation policy does not match the diagnostic report policy");
  }
  if (input.privateSidecar.catalogueSnapshotId !== snapshot.snapshotId) {
    throw new TypeError("Private provenance sidecar does not match the diagnostic snapshot");
  }
  if (input.privateSidecar.benchmarkId !== input.benchmarkId) {
    throw new TypeError("Private provenance sidecar does not match the diagnostic benchmark");
  }

  const itemById = new Map(snapshot.items.map(item => [item.benchmarkEntityId, item] as const));
  const retrieval = service.retrievalEligibility.retrieval;
  const retrievalById = new Map(retrieval.candidates.map(candidate => [candidate.canonicalId, candidate] as const));

  const ranked = [...service.assessments].sort((left, right) =>
    right.relevanceScore - left.relevanceScore ||
    left.candidateId.localeCompare(right.candidateId),
  );
  const rankById = new Map(ranked.map((assessment, index) => [assessment.candidateId, index + 1] as const));

  const synopsisShadowById = new Map(ranked.map(assessment => {
    const item = itemById.get(assessment.candidateId);
    if (!item) throw new TypeError(`Ranked candidate ${assessment.candidateId} is missing from the snapshot`);
    return [assessment.candidateId, extractAniListSynopsisShadowEvidence(item)] as const;
  }));
  const synopsisShadowFor = (candidateId: string) => synopsisShadowById.get(candidateId as typeof ranked[number]["candidateId"]) ?? [];
  const synopsisShadowFeatureCandidateCounts = Object.fromEntries(
    SYNOPSIS_SHADOW_FEATURES.map(feature => [feature, 0]),
  ) as Record<(typeof SYNOPSIS_SHADOW_FEATURES)[number], number>;
  let synopsisDescriptionsPresent = 0;
  let synopsisCandidatesWithEvidence = 0;
  let synopsisEvidenceObservationCount = 0;
  for (const assessment of ranked) {
    const item = itemById.get(assessment.candidateId);
    if (item?.description?.trim()) synopsisDescriptionsPresent += 1;
    const evidence = synopsisShadowFor(assessment.candidateId);
    if (evidence.length > 0) synopsisCandidatesWithEvidence += 1;
    synopsisEvidenceObservationCount += evidence.length;
    for (const feature of new Set(evidence.map(entry => entry.feature))) {
      if (feature in synopsisShadowFeatureCandidateCounts) {
        synopsisShadowFeatureCandidateCounts[feature as keyof typeof synopsisShadowFeatureCandidateCounts] += 1;
      }
    }
  }

  const candidateDetail = (assessment: typeof ranked[number]) => {
    const item = itemById.get(assessment.candidateId);
    const retrieved = retrievalById.get(assessment.candidateId);
    if (!item || !retrieved) {
      throw new TypeError(`Ranked candidate ${assessment.candidateId} is missing snapshot or retrieval evidence`);
    }
    return {
      candidateId: assessment.candidateId,
      title: titleFor(item),
      titleVariants: {
        english: item.titles.english,
        romaji: item.titles.romaji,
        native: item.titles.native,
      },
      releaseStatus: item.status,
      format: item.format,
      releaseYear: item.releaseYear,
      relevanceScore: assessment.relevanceScore,
      relevanceRank: rankById.get(assessment.candidateId)!,
      retrievalOrder: retrieved.retrievalOrder,
      channelCount: retrieved.channelCount,
      retrievalContributions: retrieved.contributions,
      retrievalEvidenceRefs: retrieved.evidenceRefs,
      scoreBreakdown: scoreFantasyProgressionDiagnostic(assessment.rankingEvidence),
      synopsisShadowEvidence: synopsisShadowFor(assessment.candidateId),
      explanation: assessment.explanation,
    };
  };

  const topAssessments = ranked.slice(0, 30);
  const bottomAssessments = ranked.slice(-30);
  const topIds = new Set(topAssessments.map(item => item.candidateId));
  const topBottomOverlapIds = bottomAssessments
    .filter(item => topIds.has(item.candidateId))
    .map(item => item.candidateId)
    .sort((a, b) => a.localeCompare(b));

  const disposition = (entry: CandidateEligibilityDisposition) => {
    const item = itemById.get(entry.candidate.canonicalId);
    if (!item) throw new TypeError(`Eligibility candidate ${entry.candidate.canonicalId} is missing from the snapshot`);
    return {
      candidateId: entry.candidate.canonicalId,
      title: titleFor(item),
      releaseStatus: item.status,
      retrievalOrder: entry.candidate.retrievalOrder,
      retrievalContributions: entry.candidate.contributions,
      reasonCodes: entry.decision.reasons,
    };
  };

  const eligibleCandidates = service.retrievalEligibility.eligibleCandidates.map(candidate => {
    const item = itemById.get(candidate.canonicalId);
    if (!item) throw new TypeError(`Eligible candidate ${candidate.canonicalId} is missing from the snapshot`);
    return {
      candidateId: candidate.canonicalId,
      title: titleFor(item),
      releaseStatus: item.status,
      retrievalOrder: candidate.retrievalOrder,
      retrievalContributions: candidate.contributions,
    };
  });

  const releaseStatusCounts: Record<string, number> = {};
  for (const candidate of retrieval.candidates) {
    const status = itemById.get(candidate.canonicalId)?.status ?? "UNKNOWN";
    releaseStatusCounts[status] = (releaseStatusCounts[status] ?? 0) + 1;
  }

  return {
    schemaVersion: 2 as const,
    reportVersion: "fantasy-progression-diagnostic-report-v2" as const,
    benchmarkId: input.benchmarkId,
    catalogueSnapshotId: snapshot.snapshotId,
    snapshotAsOfDate: snapshot.asOfDate,
    snapshotCapturedAt: snapshot.capturedAt,
    createdAt: input.createdAt,
    queryId: input.queryId,
    query: {
      task: service.request.task,
      requestId: service.request.requestId,
      requestedAt: service.request.requestedAt,
      limit: service.request.limit,
      hardConstraints: service.request.hardConstraints ?? null,
      featureTargets: service.request.featureTargets,
    },
    experimental: true as const,
    calibrationStatus: "not-calibrated" as const,
    scoringPolicyVersion: service.scoringPolicyVersion,
    featureMapVersion: ANILIST_BENCHMARK_FEATURE_MAP_VERSION,
    policies: {
      listOptimisation: input.listPolicy,
      explanation: input.explanationPolicy,
      eligibilityFreshness: input.eligibilityFreshnessPolicy,
    },
    summary: service.diagnostics,
    synopsisShadowAudit: {
      ruleVersion: ANILIST_SYNOPSIS_SHADOW_RULE_VERSION,
      evaluatedCandidateCount: ranked.length,
      descriptionsPresent: synopsisDescriptionsPresent,
      descriptionsMissing: ranked.length - synopsisDescriptionsPresent,
      candidatesWithEvidence: synopsisCandidatesWithEvidence,
      evidenceObservationCount: synopsisEvidenceObservationCount,
      featureCandidateCounts: synopsisShadowFeatureCandidateCounts,
      matches: ranked.flatMap(assessment => {
        const evidence = synopsisShadowFor(assessment.candidateId);
        if (evidence.length === 0) return [];
        const item = itemById.get(assessment.candidateId);
        if (!item) throw new TypeError(`Synopsis shadow candidate ${assessment.candidateId} is missing from the snapshot`);
        return [{
          candidateId: assessment.candidateId,
          title: titleFor(item),
          relevanceRank: rankById.get(assessment.candidateId)!,
          evidence,
        }];
      }),
    },
    releaseGate: {
      enabled: true as const,
      allowedStatuses: ["FINISHED", "RELEASING", "HIATUS"] as const,
      excludedStatuses: ["NOT_YET_RELEASED", "CANCELLED"] as const,
      unknownStatusDisposition: "needs-evidence" as const,
      retrievedStatusCounts: Object.fromEntries(Object.entries(releaseStatusCounts).sort(([a], [b]) => a.localeCompare(b))),
    },
    ranking: {
      rankedCandidateCount: ranked.length,
      topCandidates: topAssessments.map(candidateDetail),
      bottomCandidates: bottomAssessments.map(candidateDetail),
      allRankedCandidateScores: ranked.map((assessment, index) => {
        const item = itemById.get(assessment.candidateId);
        if (!item) throw new TypeError(`Ranked candidate ${assessment.candidateId} is missing from the snapshot`);
        return {
          rank: index + 1,
          candidateId: assessment.candidateId,
          title: titleFor(item),
          releaseStatus: item.status,
          relevanceScore: assessment.relevanceScore,
          retrievalOrder: assessment.retrievalOrder,
        };
      }),
      topBottomOverlapIds,
    },
    listOptimisedSelection: service.list.selected.map(selection => {
      const item = itemById.get(selection.candidateId);
      if (!item) throw new TypeError(`Selected candidate ${selection.candidateId} is missing from the snapshot`);
      return {
        ...selection,
        title: titleFor(item),
        releaseStatus: item.status,
        synopsisShadowEvidence: synopsisShadowFor(selection.candidateId),
      };
    }),
    eligibility: {
      eligibleCandidates,
      excludedCandidates: service.retrievalEligibility.excludedCandidates.map(disposition),
      needsEvidenceCandidates: service.retrievalEligibility.needsEvidenceCandidates.map(disposition),
      diagnostics: service.retrievalEligibility.diagnostics,
    },
    retrievalProvenance: {
      diagnostics: retrieval.diagnostics,
      channelCandidateSets: retrieval.channelCandidates ?? [],
      candidateChannelContributions: retrieval.candidates.map(candidate => ({
        candidateId: candidate.canonicalId,
        retrievalOrder: candidate.retrievalOrder,
        channelCount: candidate.channelCount,
        contributions: candidate.contributions,
        evidenceRefs: candidate.evidenceRefs,
      })),
      poolProvenance: input.privateSidecar.provenance,
      poolDiagnostics: input.privateSidecar.diagnostics,
      retrievalAudit: input.privateSidecar.retrievalAudit ?? [],
    },
    interpretationNotes: [
      "This is a query-specific experimental diagnostic, not a calibrated production relevance model.",
      "Top and bottom lists use raw relevance scores before list-level optimisation.",
      "List-optimised selection is reported separately and must not be mistaken for raw relevance rank.",
      "Unknown feature evidence is reported as unknown and is not converted into a positive or negative match.",
      "Synopsis-rule evidence and matched spans are private shadow diagnostics only; they do not contribute to retrieval or relevance scoring.",
      "The complete synopsis-shadow match list is private and exists to audit every matched candidate, not only the raw top/bottom lists.",
      "Release status is not proof of legal streaming availability in the user's region.",
    ],
  };
}
