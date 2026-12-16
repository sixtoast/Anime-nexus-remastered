import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import type { PreferenceEvidence, RecommendationRequest } from "./domain/recommendation.ts";
import { buildUserPreferenceProfile } from "./user-preference-profile.ts";
import { aggregatePreferenceEvidence } from "./recommendation-preferences.ts";
import type { RecommendationFeedbackService, ConsentedPreferenceSnapshot } from "./recommendation-feedback-service.ts";
import type { RecommendationEventLedger, RecommendationLedgerEvent } from "./recommendation-event-ledger.ts";
import { buildProductionCatalogueSnapshot, type ProductionCatalogueSnapshot } from "./production-catalogue-snapshot.ts";
import type { EligibilityMetadataFreshnessPolicy } from "./eligibility-metadata.ts";
import type { RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type { RecommendationScoringPolicy } from "./recommendation-service.ts";
import type { RecommendationListOptimisationPolicy } from "./recommendation-list-optimiser.ts";
import type { RecommendationExplanationPolicy } from "./recommendation-explanation.ts";
import { runProductionRecommendation } from "./production-recommendation-runtime.ts";

const fetchedAt = "2026-12-16T09:00:00.000Z";
const now = "2026-12-16T10:00:00.000Z";
const canonicalId = createCanonicalAnimeId("production-runtime-anime-0001");

function fact<T>(value: T | null) {
  return {
    value,
    provenance: {
      source: "anilist" as const,
      sourceField: "fixture",
      reliability: "provider-record" as const,
      fetchedAt,
    },
  };
}

function record(adult: boolean | null = false): AnimeDetailRecord {
  return {
    identity: {
      canonicalId: null,
      anilistId: 101,
      malId: null,
      providerIdentifiers: [createProviderIdentifier("anilist", 101)],
      mappingEvidence: [],
      mappingStatus: "provider-only",
    },
    titles: {
      preferred: fact("Runtime Fixture"),
      english: fact("Runtime Fixture"),
      romaji: fact(null),
      native: fact(null),
    },
    synopsis: fact("An action series used to test production runtime composition."),
    format: fact("TV"),
    status: fact("FINISHED"),
    season: fact("SPRING"),
    seasonYear: fact(2024),
    startDate: fact("2024-04-01"),
    endDate: fact(null),
    episodes: fact(12),
    episodeDurationMinutes: fact(24),
    genres: fact(["Action"]),
    tags: fact([]),
    studios: fact([]),
    averageScore: fact(80),
    meanScore: fact(80),
    popularity: fact(1000),
    favourites: fact(10),
    adult: fact(adult),
    providerCoverAccent: fact(null),
    trailer: fact(null),
    relations: fact([]),
    recommendations: fact([]),
    sourceUrl: "https://anilist.co/anime/101",
    fetchedAt,
    providerUpdatedAt: null,
  };
}

function snapshot(): ProductionCatalogueSnapshot {
  const identity = createResolvedAnimeIdentity({
    canonicalId,
    identifiers: [createProviderIdentifier("anilist", 101)],
    mappingStatus: "provider-only",
  });
  return buildProductionCatalogueSnapshot({
    records: [record()],
    identitiesByAniListId: new Map([[101, identity]]),
    identityRevision: 9,
    createdAt: fetchedAt,
    coverage: {
      provider: "anilist",
      scope: "bounded-discovery-cohort",
      slices: [{
        sort: "POPULARITY_DESC",
        pageSize: 50,
        maxPages: 100,
        pagesFetched: 1,
        recordObservations: 1,
        hasMoreBeyondWindow: false,
      }],
      sourceRecordCount: 1,
      uniqueRecordCount: 1,
      duplicateObservationCount: 0,
    },
  }).snapshot;
}

const freshnessPolicy: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "runtime-test-freshness-v1",
  maxAgeMsByField: {
    format: 30 * 86_400_000,
    episodes: 30 * 86_400_000,
    episodeDurationMinutes: 30 * 86_400_000,
    totalRuntimeMinutes: 30 * 86_400_000,
    releaseYear: 365 * 86_400_000,
    releaseStatus: 30 * 86_400_000,
    audioLanguages: 7 * 86_400_000,
    hasDub: 7 * 86_400_000,
    contentTags: 30 * 86_400_000,
    availability: 86_400_000,
  },
};

const userState: RecommendationEligibilityUserState = {
  blockedIds: [],
  hiddenIds: [],
  alreadySeenIds: [],
  inProgressIds: [],
  deferred: [],
};

const request: RecommendationRequest = {
  task: "mood",
  limit: 5,
  requestId: "production-runtime-test",
  requestedAt: now,
  featureTargets: [{
    feature: "action-intensity",
    direction: "prefer",
    importance: "strong",
  }],
  hardConstraints: { formats: ["TV"] },
};

const listPolicy: RecommendationListOptimisationPolicy = {
  policyVersion: "runtime-test-list-v1",
  maxItems: 5,
  maxPerFranchise: null,
  diversityWeight: 0,
  minimumRelevance: 0,
  relationshipConfidenceThreshold: 0.8,
  minimumComparableFeatures: 1,
};

const explanationPolicy: RecommendationExplanationPolicy = {
  policyVersion: "runtime-test-explanation-v1",
  minimumFit: 0.5,
  minimumCandidateConfidence: 0.5,
  minimumCandidateCoverage: 0.3,
  minimumPreferenceCoverage: 0,
  horizons: ["stable", "recent", "session"],
  includeClusters: true,
  includeExplicitIntent: true,
  maxReasons: 5,
};

function ledgerSnapshot(revision: number, action: "granted" | "withdrawn") {
  const event: RecommendationLedgerEvent = {
    schemaVersion: 1,
    kind: "consent",
    scope: "recommendation-learning",
    action,
    policyVersion: "runtime-test-consent-v1",
    eventId: `runtime-consent-${revision}-${action}`,
    occurredAt: now,
    recordedAt: now,
  };
  const ledger: RecommendationEventLedger = { schemaVersion: 1, events: [event] };
  return { ledger, revision, eventCount: 1, lastUpdatedAt: now };
}

async function run(input: {
  readonly learningConsent?: "granted" | "withdrawn";
  readonly afterScoringConsent?: "granted" | "withdrawn";
  readonly afterScoringRevision?: number;
  readonly preferenceEvidence?: readonly PreferenceEvidence[];
  readonly freshness?: EligibilityMetadataFreshnessPolicy;
  readonly snapshot?: ProductionCatalogueSnapshot;
  readonly score?: (input: Parameters<RecommendationScoringPolicy["score"]>[0]) => number;
  readonly feedbackService?: Pick<RecommendationFeedbackService, "buildPreferenceSnapshot" | "snapshot">;
} = {}) {
  let scoreCalls = 0;
  const scoringPolicy: RecommendationScoringPolicy = {
    policyVersion: "runtime-test-scorer-v1",
    score: (value) => {
      scoreCalls++;
      return input.score?.(value) ?? 0.75;
    },
  };
  const evidence = input.preferenceEvidence ?? [];
  const feedbackService: Pick<RecommendationFeedbackService, "buildPreferenceSnapshot" | "snapshot"> = input.feedbackService ?? {
    async snapshot() {
      return ledgerSnapshot(
        input.afterScoringRevision ?? 17,
        input.afterScoringConsent ?? input.learningConsent ?? "granted",
      );
    },
    async buildPreferenceSnapshot(args): Promise<ConsentedPreferenceSnapshot | null> {
      assert.equal(args.asOf, now);
      assert.deepEqual(args.itemProfiles.map(profile => profile.canonicalId), [canonicalId]);
      if (input.learningConsent === "withdrawn") return null;
      return {
        snapshotRevision: 17,
        asOf: args.asOf,
        preferences: buildUserPreferenceProfile({
          evidence,
          itemProfiles: args.itemProfiles,
          asOf: args.asOf,
          aggregationPolicy: args.aggregationPolicy,
          clusterPolicy: args.clusterPolicy,
        }),
        aggregates: aggregatePreferenceEvidence({
          evidence,
          asOf: args.asOf,
          policy: args.aggregationPolicy,
        }),
      };
    },
  };
  const result = await runProductionRecommendation({
    snapshot: input.snapshot ?? snapshot(),
    request,
    now,
    feedbackService,
    userState,
    eligibilityFreshnessPolicy: input.freshness ?? freshnessPolicy,
    scoringPolicy,
    listPolicy,
    explanationPolicy,
  });
  return { result, scoreCalls };
}

describe("production recommendation runtime", () => {
  it("composes a validated catalogue snapshot into the unified recommendation service", async () => {
    const { result, scoreCalls } = await run();
    assert.equal(result.status, "ready");
    if (result.status !== "ready") return;
    assert.equal(result.runtime.catalogueGenerationId, snapshot().generationId);
    assert.equal(result.runtime.identityRevision, 9);
    assert.equal(result.runtime.indexedProfileCount, 1);
    assert.equal(result.runtime.eligibilityMetadataRecordCount, 1);
    assert.equal(result.runtime.missingEligibilityMetadataCount, 0);
    assert.equal(result.recommendation.diagnostics.retrievedCount, 1);
    assert.equal(result.recommendation.diagnostics.scoredCount, 1);
    assert.equal(result.recommendation.list.selected[0]?.candidateId, canonicalId);
    assert.equal(scoreCalls, 1);
  });

  it("ignores supplied preference evidence when the feedback service reports withdrawn consent", async () => {
    const evidence: PreferenceEvidence = {
      itemId: canonicalId,
      feature: "action-intensity",
      event: "explicit-like",
      direction: "positive",
      evidenceClass: "explicit-positive",
      strength: 1,
      confidence: 1,
      occurredAt: now,
      sourceEventId: "withdrawn-consent-event",
    };
    const { result } = await run({
      learningConsent: "withdrawn",
      preferenceEvidence: [evidence],
    });
    assert.equal(result.status, "ready");
    if (result.status !== "ready") return;
    assert.equal(result.runtime.preferenceSnapshotRevision, null);
    assert.equal(result.runtime.preferenceEvidenceUsedCount, 0);
    assert.equal(result.runtime.hasConsentedPreferenceSnapshot, false);
  });

  it("uses the revision-verified preference snapshot when consent is active", async () => {
    const evidence: PreferenceEvidence = {
      itemId: canonicalId,
      feature: "action-intensity",
      event: "explicit-like",
      direction: "positive",
      evidenceClass: "explicit-positive",
      strength: 1,
      confidence: 1,
      occurredAt: now,
      sourceEventId: "granted-consent-event",
    };
    const { result } = await run({ learningConsent: "granted", preferenceEvidence: [evidence] });
    assert.equal(result.status, "ready");
    if (result.status !== "ready") return;
    assert.equal(result.runtime.preferenceSnapshotRevision, 17);
    assert.equal(result.runtime.preferenceEvidenceUsedCount, 1);
    assert.equal(result.runtime.hasConsentedPreferenceSnapshot, true);
  });

  it("does not call the scorer when a hard-constraint fact has expired", async () => {
    const stalePolicy: EligibilityMetadataFreshnessPolicy = {
      ...freshnessPolicy,
      policyVersion: "runtime-expired-format-v1",
      maxAgeMsByField: { ...freshnessPolicy.maxAgeMsByField, format: 1 },
    };
    const { result, scoreCalls } = await run({ freshness: stalePolicy });
    assert.equal(result.status, "ready");
    if (result.status !== "ready") return;
    assert.equal(result.recommendation.diagnostics.scoredCount, 0);
    assert.equal(result.recommendation.diagnostics.needsEvidenceCount, 1);
    assert.equal(scoreCalls, 0);
  });

  it("rejects snapshots whose content-addressed integrity has changed", async () => {
    const valid = snapshot();
    const invalid = { ...valid, contentSha256: "0".repeat(64) };
    await assert.rejects(() => run({ snapshot: invalid }), /content hash or generation ID/);
  });

  it("produces identical recommendation output for identical evidence snapshots", async () => {
    const first = (await run()).result;
    const second = (await run()).result;
    assert.deepEqual(first, second);
  });

  it("rejects a preference snapshot built for a different request timestamp", async () => {
    const mismatchedService: Pick<RecommendationFeedbackService, "buildPreferenceSnapshot" | "snapshot"> = {
      async snapshot() { return ledgerSnapshot(18, "granted"); },
      async buildPreferenceSnapshot(args) {
        return {
          snapshotRevision: 18,
          asOf: "2026-12-16T09:59:00.000Z",
          preferences: buildUserPreferenceProfile({
            evidence: [],
            itemProfiles: args.itemProfiles,
            asOf: "2026-12-16T09:59:00.000Z",
          }),
          aggregates: aggregatePreferenceEvidence({
            evidence: [],
            asOf: "2026-12-16T09:59:00.000Z",
          }),
        };
      },
    };
    await assert.rejects(
      () => run({ feedbackService: mismatchedService }),
      /Preference snapshot revision or timestamp is invalid/,
    );
  });


  it("discards a personalised result if learning consent is withdrawn during scoring", async () => {
    const { result, scoreCalls } = await run({
      learningConsent: "granted",
      afterScoringConsent: "withdrawn",
      afterScoringRevision: 18,
    });
    assert.equal(result.status, "discarded");
    if (result.status !== "discarded") return;
    assert.equal(result.reason, "consent-withdrawn");
    assert.equal(result.preferenceSnapshotRevision, 17);
    assert.equal(result.currentLedgerRevision, 18);
    assert.equal("recommendation" in result, false);
    assert.equal(scoreCalls, 1);
  });

  it("discards a personalised result if the preference ledger changes during scoring", async () => {
    const { result, scoreCalls } = await run({
      learningConsent: "granted",
      afterScoringConsent: "granted",
      afterScoringRevision: 18,
    });
    assert.equal(result.status, "discarded");
    if (result.status !== "discarded") return;
    assert.equal(result.reason, "ledger-revision-changed");
    assert.equal(result.preferenceSnapshotRevision, 17);
    assert.equal(result.currentLedgerRevision, 18);
    assert.equal("recommendation" in result, false);
    assert.equal(scoreCalls, 1);
  });

});
