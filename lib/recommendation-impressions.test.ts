import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import type { ItemProfile, PreferenceEvidence, RecommendationRequest } from "./domain/recommendation.ts";
import { LocalAnimeIndex } from "./local-anime-index.ts";
import { aggregatePreferenceEvidence } from "./recommendation-preferences.ts";
import { buildUserPreferenceProfile } from "./user-preference-profile.ts";
import type { CandidateEligibilityFacts, RecommendationEligibilityUserState } from "./recommendation-eligibility.ts";
import type {
  EligibilityMetadataFreshnessPolicy,
  SourceAttributedEligibilityRecord,
} from "./eligibility-metadata.ts";
import { recommendAnime } from "./recommendation-service.ts";
import { openRecommendationLedgerStore } from "./recommendation-event-ledger-store.ts";
import { createRecommendationFeedbackService, type RecommendationFeedbackService } from "./recommendation-feedback-service.ts";
import { recordRecommendationImpressions, type RecommendationImpressionIdentity } from "./recommendation-impressions.ts";

const now = "2026-12-15T12:00:00.000Z";
const snapshotId = "catalogue-impression-test-v1";
const eligibilityFreshnessPolicy: EligibilityMetadataFreshnessPolicy = {
  policyVersion: "impression-freshness-v1",
  maxAgeMsByField: {
    format: 30 * 86_400_000, episodes: 30 * 86_400_000,
    episodeDurationMinutes: 30 * 86_400_000, totalRuntimeMinutes: 30 * 86_400_000,
    releaseYear: 365 * 86_400_000, releaseStatus: 30 * 86_400_000,
    audioLanguages: 7 * 86_400_000,
    hasDub: 7 * 86_400_000, contentTags: 30 * 86_400_000,
    availability: 86_400_000,
  },
};
const ids = [1, 2, 3].map(value => createCanonicalAnimeId(`01JIMPRESSION000${value}`));
const facts: CandidateEligibilityFacts = {
  format: "TV", episodes: 12, episodeDurationMinutes: 24, totalRuntimeMinutes: null,
  releaseYear: 2024, audioLanguages: ["English"], hasDub: true, contentTags: [], availability: null,
};
const userState: RecommendationEligibilityUserState = {
  blockedIds: [], hiddenIds: [], alreadySeenIds: [], inProgressIds: [], deferred: [],
};
let databaseSequence = 0;

function profile(canonicalId: typeof ids[number], romance: number): ItemProfile {
  return {
    schemaVersion: 1, canonicalId, facts: [], relationships: [], profileUpdatedAt: now,
    features: [{
      feature: "romance", dimension: "emotional",
      value: { kind: "scaled", value: romance, scale: "0-1" },
      confidence: 0.95, coverage: 0.9, source: "human-annotation",
      sourceRef: `annotation:${canonicalId}`, observedAt: now, ruleVersion: "impression-test-v1",
    }],
  };
}

function metadata(canonicalId: typeof ids[number]): SourceAttributedEligibilityRecord {
  return {
    schemaVersion: 1, canonicalId, catalogueSnapshotId: snapshotId, capturedAt: now, facts,
    provenance: {
      format: {
        source: "anilist", sourceField: "Media.format", sourceRef: `anilist:${canonicalId}`,
        observedAt: now, retrievedAt: now, freshness: "current",
      },
    },
  };
}

function buildRecommendation() {
  const items = [profile(ids[0]!, 0.9), profile(ids[1]!, 0.7), profile(ids[2]!, 0.4)];
  const evidence: PreferenceEvidence[] = [];
  const request: RecommendationRequest = {
    task: "mood", limit: 2, requestId: "impression-request", requestedAt: now,
    featureTargets: [{ feature: "romance", direction: "prefer", importance: "strong" }],
    hardConstraints: { formats: ["TV"] },
  };
  const preferences = buildUserPreferenceProfile({ evidence, itemProfiles: [], asOf: now });
  const aggregates = aggregatePreferenceEvidence({ evidence, asOf: now });
  return recommendAnime({
    request, now, index: new LocalAnimeIndex(items), preferences, aggregates,
    eligibilityMetadataById: new Map(items.map(item => [item.canonicalId, metadata(item.canonicalId)] as const)),
    catalogueSnapshotId: snapshotId, eligibilityFreshnessPolicy, userState,
    itemProfilesById: new Map(items.map(item => [item.canonicalId, item] as const)),
    scoringPolicy: {
      policyVersion: "impression-test-scorer-v1",
      score: ({ evidence: ranking }) => ranking.explicitIntent[0]?.fit ?? 0,
    },
    listPolicy: {
      policyVersion: "impression-test-list-v1", maxItems: 5, maxPerFranchise: null,
      diversityWeight: 0, minimumRelevance: 0, relationshipConfidenceThreshold: 0.8,
      minimumComparableFeatures: 1,
    },
    explanationPolicy: {
      policyVersion: "impression-test-explanation-v1", minimumFit: 0.5,
      minimumCandidateConfidence: 0.8, minimumCandidateCoverage: 0.8,
      minimumPreferenceCoverage: 0.5, horizons: ["stable", "recent", "session"],
      includeClusters: true, includeExplicitIntent: true, maxReasons: 5,
    },
  });
}

function identities(result: ReturnType<typeof buildRecommendation>): ReadonlyMap<typeof ids[number], RecommendationImpressionIdentity> {
  return new Map(result.list.selected.map((selection, index) => [
    selection.candidateId,
    { eventId: `impression-event-${index + 1}`, impressionId: `impression-id-${index + 1}` },
  ] as const));
}

function databaseName(): string {
  databaseSequence += 1;
  return `anime-nexus-impressions-${databaseSequence}`;
}

async function withService<T>(callback: (service: RecommendationFeedbackService) => Promise<T>): Promise<T> {
  const factory = new IDBFactory();
  const name = databaseName();
  const store = await openRecommendationLedgerStore(factory, { databaseName: name });
  const service = createRecommendationFeedbackService(store);
  try {
    return await callback(service);
  } finally {
    store.close();
    await new Promise<void>((resolve, reject) => {
      const request = factory.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("Unable to delete test database"));
      request.onblocked = () => reject(new Error("Test database deletion was blocked"));
    }).catch(() => undefined);
  }
}

function recordInput(
  feedback: RecommendationFeedbackService,
  recommendation = buildRecommendation(),
  identityMap?: ReadonlyMap<typeof ids[number], RecommendationImpressionIdentity>,
) {
  return {
    recommendation, feedback, recommendationSetId: "impression-set-1", engineVersion: "engine-v1",
    occurredAt: now, recordedAt: now, identitiesByCandidateId: identityMap ?? identities(recommendation),
  };
}

describe("recommendation impression recording", () => {
  it("records only the displayed list in one consented ledger revision", async () => {
    await withService(async service => {
      await service.setConsent({
        eventId: "consent-granted", action: "granted", policyVersion: "recommendation-learning-v1",
        occurredAt: now, recordedAt: now,
      });
      const recommendation = buildRecommendation();
      const result = await recordRecommendationImpressions(recordInput(service, recommendation));
      assert.equal(result.status, "recorded");
      assert.equal(result.recordedCount, 2);
      const snapshot = await service.snapshot();
      assert.equal(snapshot.revision, 2);
      assert.equal(snapshot.eventCount, 3);
      const impressions = snapshot.ledger.events.filter(event => event.kind === "impression");
      assert.deepEqual(impressions.map(event => event.kind === "impression" ? event.position : -1), [0, 1]);
      assert.deepEqual(impressions.map(event => event.kind === "impression" ? event.rank : -1), [1, 2]);
      assert.ok(impressions.every(event => event.kind === "impression" && event.requestId === "impression-request"));
      assert.ok(impressions.every(event => event.kind === "impression" && event.retrievalSources.length > 0));
    });
  });

  it("does not record anything when learning consent is absent", async () => {
    await withService(async service => {
      const result = await recordRecommendationImpressions(recordInput(service));
      assert.equal(result.status, "consent-not-granted");
      assert.equal(result.recordedCount, 0);
      assert.equal((await service.snapshot()).eventCount, 0);
    });
  });

  it("rejects missing impression identities before writing any event", async () => {
    await withService(async service => {
      await service.setConsent({
        eventId: "consent-granted", action: "granted", policyVersion: "recommendation-learning-v1",
        occurredAt: now, recordedAt: now,
      });
      await assert.rejects(
        recordRecommendationImpressions(recordInput(service, buildRecommendation(), new Map())),
        /missing recommendation impression evidence or identity/i,
      );
      assert.equal((await service.snapshot()).eventCount, 1);
    });
  });

  it("does not partially record a set if consent is withdrawn between snapshot and append", async () => {
    await withService(async service => {
      await service.setConsent({
        eventId: "consent-granted", action: "granted", policyVersion: "recommendation-learning-v1",
        occurredAt: now, recordedAt: now,
      });
      const originalSnapshot = await service.snapshot();
      const racingFeedback: RecommendationFeedbackService = {
        ...service,
        snapshot: async () => originalSnapshot,
        recordBatch: async (events, expectedRevision) => {
          await service.setConsent({
            eventId: "consent-withdrawn", action: "withdrawn", policyVersion: "recommendation-learning-v1",
            occurredAt: now, recordedAt: now,
          });
          return service.recordBatch(events, expectedRevision);
        },
      };
      await assert.rejects(
        recordRecommendationImpressions(recordInput(racingFeedback)),
        /consent must be active/i,
      );
      const snapshot = await service.snapshot();
      assert.equal(snapshot.ledger.events.filter(event => event.kind === "impression").length, 0);
      assert.equal(snapshot.ledger.events.filter(event => event.kind === "consent").length, 2);
    });
  });
});
