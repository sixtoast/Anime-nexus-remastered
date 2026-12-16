import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type {
  ItemProfile,
  PreferenceEvidence,
  RecommendationRequest,
} from "./domain/recommendation.ts";
import type {
  RecommendationEventLedger,
  RecommendationLedgerEvent,
} from "./recommendation-event-ledger.ts";
import type {
  RecommendationFeedbackService,
  ConsentedPreferenceSnapshot,
} from "./recommendation-feedback-service.ts";
import { buildUserPreferenceProfile } from "./user-preference-profile.ts";
import { aggregatePreferenceEvidence } from "./recommendation-preferences.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";
import type { ProductionCatalogueRuntimeContext } from "./production-catalogue-runtime.ts";
import type { SourceAttributedEligibilityRecord, EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { RecommendationScoringPolicy } from "./recommendation-service.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";
import { runConsentedProductionRecommendation } from "./consented-production-recommendation.ts";

const now = "2026-12-16T12:00:00.000Z";
const snapshotId = "catalogue-consent-runtime-v1";
const ids = [1, 2, 3].map(value => createCanonicalAnimeId(`01JCONSENT000${value}`));
const userState: RecommendationEligibilityUserState = {
  blockedIds: [], hiddenIds: [], alreadySeenIds: [], inProgressIds: [], deferred: [],
};
const freshnessPolicy: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "consent-runtime-freshness-v1",
  maxAgeMsByField: {
    format: 30 * 86_400_000, episodes: 30 * 86_400_000,
    episodeDurationMinutes: 30 * 86_400_000, totalRuntimeMinutes: 30 * 86_400_000,
    releaseYear: 365 * 86_400_000,
    releaseStatus: 30 * 86_400_000, audioLanguages: 7 * 86_400_000,
    hasDub: 7 * 86_400_000, contentTags: 30 * 86_400_000,
    availability: 86_400_000,
  },
};

function profile(canonicalId: typeof ids[number], romance: number): ItemProfile {
  return {
    schemaVersion: 1, canonicalId, facts: [], relationships: [], profileUpdatedAt: now,
    features: [{
      feature: "romance", dimension: "emotional",
      value: { kind: "scaled", value: romance, scale: "0-1" },
      confidence: 0.95, coverage: 0.9, source: "human-annotation",
      sourceRef: `annotation:${canonicalId}`, observedAt: now, ruleVersion: "consent-test-v1",
    }],
  };
}
function metadata(canonicalId: typeof ids[number]): SourceAttributedEligibilityRecord {
  return {
    schemaVersion: 1, canonicalId, catalogueSnapshotId: snapshotId, capturedAt: now,
    facts: {
      format: "TV", episodes: 12, episodeDurationMinutes: 24, totalRuntimeMinutes: null,
      releaseYear: 2024, audioLanguages: ["English"], hasDub: true, contentTags: [], availability: null,
    },
    provenance: {
      format: {
        source: "anilist", sourceField: "Media.format", sourceRef: `anilist:${canonicalId}`,
        observedAt: now, retrievedAt: now, freshness: "current",
      },
    },
  };
}
const itemProfiles = [profile(ids[0]!, 0.9), profile(ids[1]!, 0.7), profile(ids[2]!, 0.4)];
const catalogue: ProductionCatalogueRuntimeContext = {
  generationId: snapshotId,
  identityRevision: 4,
  profileCount: itemProfiles.length,
  index: new LocalAnimeIndex(itemProfiles),
  itemProfilesById: new Map(itemProfiles.map(item => [item.canonicalId, item] as const)),
  eligibilityMetadataById: new Map(itemProfiles.map(item => [item.canonicalId, metadata(item.canonicalId)] as const)),
};
const request: RecommendationRequest = {
  task: "mood", limit: 2, requestId: "consented-runtime-test", requestedAt: now,
  featureTargets: [{ feature: "romance", direction: "prefer", importance: "strong" }],
  hardConstraints: { formats: ["TV"] },
};
const scoringPolicy: RecommendationScoringPolicy = {
  policyVersion: "injected-test-scorer-v1",
  score: ({ evidence }) => evidence.explicitIntent[0]?.fit ?? 0,
};
const listPolicy: RecommendationListOptimisationPolicy = {
  policyVersion: "injected-test-list-v1", maxItems: 10, maxPerFranchise: null,
  diversityWeight: 0, minimumRelevance: 0, relationshipConfidenceThreshold: 0.8,
  minimumComparableFeatures: 1,
};
const explanationPolicy: RecommendationExplanationPolicy = {
  policyVersion: "injected-test-explanation-v1",
  minimumFit: 0.5, minimumCandidateConfidence: 0.8, minimumCandidateCoverage: 0.8,
  minimumPreferenceCoverage: 0.5, horizons: ["stable", "recent", "session"],
  includeClusters: true, includeExplicitIntent: true, maxReasons: 5,
};

function consentEvent(action: "granted" | "withdrawn" = "granted"): RecommendationLedgerEvent {
  return {
    schemaVersion: 1, kind: "consent", scope: "recommendation-learning",
    action, policyVersion: "test-consent-v1", eventId: `consent-${action}`,
    occurredAt: now, recordedAt: now,
  };
}
function ledgerSnapshot(revision: number, action: "granted" | "withdrawn" = "granted") {
  const ledger: RecommendationEventLedger = { schemaVersion: 1, events: [consentEvent(action)] };
  return { ledger, revision, eventCount: 1, lastUpdatedAt: now };
}
function preferenceSnapshot(asOf: string, revision: number): ConsentedPreferenceSnapshot {
  const evidence: PreferenceEvidence[] = [];
  return {
    snapshotRevision: revision,
    asOf,
    preferences: buildUserPreferenceProfile({ evidence, itemProfiles, asOf }),
    aggregates: aggregatePreferenceEvidence({ evidence, asOf }),
  };
}
function feedbackService(options: {
  readonly initial?: ReturnType<typeof ledgerSnapshot>;
  readonly afterScoring?: ReturnType<typeof ledgerSnapshot>;
  readonly snapshotUnavailable?: boolean;
  readonly scorerCounter?: { count: number };
} = {}): RecommendationFeedbackService {
  let reads = 0;
  return {
    async snapshot() {
      reads += 1;
      return reads === 1
        ? options.initial ?? ledgerSnapshot(1)
        : options.afterScoring ?? options.initial ?? ledgerSnapshot(1);
    },
    async buildPreferenceSnapshot(input: {
      readonly asOf: string;
      readonly itemProfiles: readonly ItemProfile[];
    }) {
      if (options.snapshotUnavailable) return null;
      return preferenceSnapshot(input.asOf, options.initial?.revision ?? 1);
    },
  } as unknown as RecommendationFeedbackService;
}
function run(service: RecommendationFeedbackService, score = scoringPolicy) {
  return runConsentedProductionRecommendation({
    catalogue, feedbackService: service, request, now, userState,
    eligibilityFreshnessPolicy: freshnessPolicy,
    scoringPolicy: score, listPolicy, explanationPolicy,
  });
}

describe("consented production recommendation orchestration", () => {
  it("does not invoke the scorer when learning consent is absent", async () => {
    let scoreCalls = 0;
    const scorer = { ...scoringPolicy, score: () => { scoreCalls += 1; return 0.5; } };
    const result = await run(feedbackService({ initial: ledgerSnapshot(3, "withdrawn") }), scorer);
    assert.deepEqual(result, { status: "consent-required", ledgerRevision: 3 });
    assert.equal(scoreCalls, 0);
  });

  it("composes the active catalogue and coherent preference snapshot when consent remains current", async () => {
    const result = await run(feedbackService());
    assert.equal(result.status, "ready");
    if (result.status !== "ready") return;
    assert.equal(result.catalogueSnapshotId, snapshotId);
    assert.equal(result.preferenceSnapshotRevision, 1);
    assert.equal(result.asOf, now);
    assert.equal(result.recommendation.diagnostics.scoredCount, 3);
    assert.equal(result.recommendation.scoringPolicyVersion, "injected-test-scorer-v1");
  });

  it("discards computed recommendations when consent is withdrawn during scoring", async () => {
    const result = await run(feedbackService({
      initial: ledgerSnapshot(1, "granted"),
      afterScoring: ledgerSnapshot(2, "withdrawn"),
    }));
    assert.deepEqual(result, {
      status: "discarded",
      reason: "consent-withdrawn",
      preferenceSnapshotRevision: 1,
      currentLedgerRevision: 2,
    });
  });

  it("discards computed recommendations when the ledger changes during scoring", async () => {
    const result = await run(feedbackService({
      initial: ledgerSnapshot(1, "granted"),
      afterScoring: ledgerSnapshot(2, "granted"),
    }));
    assert.deepEqual(result, {
      status: "discarded",
      reason: "ledger-revision-changed",
      preferenceSnapshotRevision: 1,
      currentLedgerRevision: 2,
    });
  });

  it("does not score when a coherent preference snapshot cannot be obtained", async () => {
    let scoreCalls = 0;
    const scorer = { ...scoringPolicy, score: () => { scoreCalls += 1; return 0.5; } };
    const result = await run(feedbackService({
      initial: ledgerSnapshot(5, "granted"),
      snapshotUnavailable: true,
    }), scorer);
    assert.deepEqual(result, { status: "preference-snapshot-unavailable", ledgerRevision: 5 });
    assert.equal(scoreCalls, 0);
  });

  it("rejects preference snapshots with a different as-of timestamp", async () => {
    const service = {
      async snapshot() { return ledgerSnapshot(1); },
      async buildPreferenceSnapshot() {
        return preferenceSnapshot("2026-12-16T11:59:00.000Z", 1);
      },
    } as unknown as RecommendationFeedbackService;
    await assert.rejects(run(service), /as-of time/);
  });
});
