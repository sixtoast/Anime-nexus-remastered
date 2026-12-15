import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCanonicalAnimeId } from "./domain/anime-identity.ts";
import { createInterpretedFeatureEvidence, type ItemProfile } from "./domain/recommendation.ts";
import { LocalAnimeIndex, normaliseSearchTerms } from "./local-anime-index.ts";

const ids = [
  createCanonicalAnimeId("01JINDEX0001"),
  createCanonicalAnimeId("01JINDEX0002"),
  createCanonicalAnimeId("01JINDEX0003"),
];
const timestamp = "2026-12-12T12:00:00.000Z";

function makeProfile(
  id: typeof ids[number],
  title: string,
  synopsis: string,
  features: Array<"romance" | "action-intensity" | "humour">,
  relationships: ItemProfile["relationships"] = [],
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
      value: { kind: "scaled", value: 0.8, scale: "0-1" },
      confidence: 0.9, coverage: 0.9, source: "human-annotation",
      sourceRef: `annotation:${id}:${index}`, observedAt: timestamp, ruleVersion: "test-v1",
    })),
    relationships,
    profileUpdatedAt: timestamp,
  };
}

describe("provider-neutral local anime index", () => {
  const profiles = [
    makeProfile(ids[0], "Starry Romance", "A quiet romance about two friends and a distant constellation.", ["romance", "humour"]),
    makeProfile(ids[1], "Steel Horizon", "A tactical action story about a pilot and a war across the stars.", ["action-intensity"]),
    makeProfile(ids[2], "Summer Letters", "A warm romantic comedy about friendship and growing together.", ["romance", "humour"]),
  ];

  it("normalises terms and removes common stop words", () => {
    assert.deepEqual(normaliseSearchTerms("The Café and the stars!"), ["cafe", "stars"]);
  });

  it("retrieves by feature with provenance and deterministic ordering", () => {
    const index = new LocalAnimeIndex(profiles);
    const hits = index.searchByFeatureTargets([
      { feature: "romance", direction: "prefer", importance: "strong" },
    ], 10);
    assert.deepEqual(hits.map((hit) => hit.canonicalId), [ids[0], ids[2]]);
    assert.ok(hits[0].evidenceRefs.length > 0);
  });

  it("builds shared postings once and retains all eligible feature provenance", () => {
    const multiSource: ItemProfile = {
      ...profiles[0],
      features: [
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.8, scale: "0-1" },
          confidence: 0.9, coverage: 0.8, source: "provider-tag",
          sourceRef: "provider:tag:romance", observedAt: timestamp, ruleVersion: "tag-v1",
        }),
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.7, scale: "0-1" },
          confidence: 0.8, coverage: 0.9, source: "human-annotation",
          sourceRef: "annotation:romance", observedAt: timestamp, ruleVersion: "manual-v1",
        }),
      ],
    };
    const index = new LocalAnimeIndex([multiSource]);
    const posting = index.getFeaturePostings("romance")[0];
    assert.equal(posting.observationCount, 2);
    assert.equal(posting.value, 0.75);
    assert.ok(Math.abs(posting.confidence - 0.85) < 1e-9);
    assert.equal(posting.coverage, 0.9);
    assert.ok(Math.abs(posting.disagreement - 0.05) < 1e-9);
    assert.deepEqual(posting.sourceRefs, ["annotation:romance", "provider:tag:romance"]);
    assert.equal(index.diagnostics.postingCount, 1);
    assert.equal(index.diagnostics.multiSourceFeatureCount, 1);
  });

  it("maintains exact posting totals across profiles and shared features", () => {
    const index = new LocalAnimeIndex(profiles);
    assert.deepEqual(index.diagnostics, {
      profileCount: 3,
      indexedFeatureCount: 3,
      postingCount: 5,
      acceptedFeatureObservationCount: 5,
      multiSourceFeatureCount: 0,
      deduplicatedObservationCount: 0,
    });
    // Repeated reads return the same exact total without deriving it from the posting map.
    assert.equal(index.diagnostics.postingCount, 5);
    assert.equal(index.diagnostics.postingCount, 5);
  });

  it("deduplicates repeated observations from one source and keeps the newest fact", () => {
    const repeatedSource: ItemProfile = {
      ...profiles[0],
      features: [
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.2, scale: "0-1" },
          confidence: 0.8, coverage: 0.8, source: "provider-tag",
          sourceRef: "provider:tag:romance", observedAt: timestamp, ruleVersion: "tag-v1",
        }),
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.9, scale: "0-1" },
          confidence: 0.9, coverage: 0.9, source: "provider-tag",
          sourceRef: "provider:tag:romance", observedAt: "2026-12-13T12:00:00.000Z", ruleVersion: "tag-v2",
        }),
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.9, scale: "0-1" },
          confidence: 0.9, coverage: 0.9, source: "human-annotation",
          sourceRef: "annotation:romance", observedAt: timestamp, ruleVersion: "manual-v1",
        }),
      ],
    };
    const index = new LocalAnimeIndex([repeatedSource]);
    const posting = index.getFeaturePostings("romance")[0];
    assert.equal(posting.observationCount, 2);
    assert.equal(posting.value, 0.9);
    assert.equal(posting.disagreement, 0);
    assert.equal(index.diagnostics.deduplicatedObservationCount, 1);
  });

  it("exposes disagreement separately when independent sources disagree", () => {
    const conflicting: ItemProfile = {
      ...profiles[0],
      features: [
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.9, scale: "0-1" },
          confidence: 0.9, coverage: 0.9, source: "provider-tag",
          sourceRef: "provider:tag:romance", observedAt: timestamp, ruleVersion: "tag-v1",
        }),
        createInterpretedFeatureEvidence({
          feature: "romance", dimension: "emotional",
          value: { kind: "scaled", value: 0.1, scale: "0-1" },
          confidence: 0.9, coverage: 0.9, source: "human-annotation",
          sourceRef: "annotation:romance", observedAt: timestamp, ruleVersion: "manual-v1",
        }),
      ],
    };
    const index = new LocalAnimeIndex([conflicting]);
    const posting = index.getFeaturePostings("romance")[0];
    assert.equal(posting.value, 0.5);
    assert.ok(posting.disagreement > 0.39);
    assert.equal(posting.confidence, 0.9);
    assert.equal(index.diagnostics.multiSourceFeatureCount, 1);
  });

  it("indexes genre and tag facts as lower-weight lexical evidence", () => {
    const tagged: ItemProfile = {
      ...profiles[0],
      facts: [
        ...profiles[0].facts,
        {
          field: "genres", value: "Action Fantasy", source: "anilist",
          sourceRef: "anilist:genres", observedAt: timestamp, retrievedAt: timestamp, freshness: "current",
        },
        {
          field: "tags", value: "Found Family Ensemble Cast", source: "anilist",
          sourceRef: "anilist:tags", observedAt: timestamp, retrievedAt: timestamp, freshness: "current",
        },
      ],
    };
    const index = new LocalAnimeIndex([tagged]);
    const genreHit = index.searchLexical(["fantasy"], 10)[0];
    const tagHit = index.searchLexical(["found", "family"], 10)[0];
    assert.equal(genreHit.canonicalId, tagged.canonicalId);
    assert.equal(tagHit.canonicalId, tagged.canonicalId);
    assert.ok(tagHit.evidenceRefs.includes("anilist:tags"));
  });

  it("uses breadth-first admission when a preference pool must be truncated", () => {
    const index = new LocalAnimeIndex([
      makeProfile(ids[0], "Action Only", "An action story.", ["action-intensity"]),
      makeProfile(ids[1], "Romance Comedy", "A romance comedy.", ["romance", "humour"]),
      makeProfile(ids[2], "Romance Only", "A romance story.", ["romance"]),
    ]);
    const preferences = {
      schemaVersion: 1 as const,
      stableEvidence: [],
      recentEvidence: [],
      sessionEvidence: [],
      clusters: [{
        id: "multi-interest",
        label: "Multiple interests",
        features: [
          { feature: "action-intensity" as const, direction: "prefer" as const, strength: 0.8, evidenceCount: 1, confidence: 0.8 },
          { feature: "romance" as const, direction: "prefer" as const, strength: 0.8, evidenceCount: 1, confidence: 0.8 },
          { feature: "humour" as const, direction: "prefer" as const, strength: 0.8, evidenceCount: 1, confidence: 0.8 },
        ],
        supportingItemCount: 3,
        cohesion: 0.7,
        lastActiveAt: timestamp,
      }],
      dimensionCoverage: [],
      generatedAt: timestamp,
    };
    const emptyWindow = (window: "stable" | "recent" | "session") => ({
      window, asOf: timestamp, features: [], includedEvidenceCount: 0, ignoredNonDirectionalCount: 0,
    });
    const aggregates = {
      schemaVersion: 1 as const,
      generatedAt: timestamp,
      stable: emptyWindow("stable"),
      recent: emptyWindow("recent"),
      session: emptyWindow("session"),
    };
    const result = index.searchByPreferenceProfile({ preferences, aggregates, limit: 1 });
    assert.deepEqual(result.hits.map(hit => hit.canonicalId), [ids[1]]);
    assert.equal(result.diagnostics.truncated, true);
    assert.deepEqual(result.hits[0].matchedFeatures, ["humour", "romance"]);
    const fullOrder = index.searchByPreferenceProfile({ preferences, aggregates, limit: 3 });
    assert.deepEqual(fullOrder.hits.map(hit => hit.canonicalId), [ids[1], ids[0], ids[2]]);
    assert.deepEqual(fullOrder.hits.map(hit => hit.matchedFeatureCount), [2, 1, 1]);
    // One visit per matching feature posting: action (1), romance (2), humour (1).
    // The lookup does not scan all catalogue profiles for each channel.
    assert.equal(result.diagnostics.featurePostingVisitCount, 4);
  });

  it("uses BM25 lexical retrieval over local title and synopsis facts", () => {
    const unrelatedProfiles = Array.from({ length: 24 }, (_, index) =>
      makeProfile(
        createCanonicalAnimeId(`01JINDEX${String(index + 200).padStart(4, "0")}`),
        `Unrelated Action ${index}`,
        "An unrelated tactical action story.",
        ["action-intensity"],
      ),
    );
    const index = new LocalAnimeIndex([...profiles, ...unrelatedProfiles]);
    const result = index.searchLexicalWithDiagnostics(["romance", "friendship"], 10);
    assert.deepEqual(result.hits.map((hit) => hit.canonicalId), [ids[0], ids[2]]);
    assert.ok(result.hits[0].score > result.hits[1].score);
    assert.ok(result.hits[0].evidenceRefs.includes(`synopsis:${ids[0]}`));
    assert.equal(result.diagnostics.indexDocumentCount, 27);
    assert.equal(result.diagnostics.lexicalPostingVisitCount, 2);
    assert.equal(result.diagnostics.candidateDocumentCount, 2);
    assert.deepEqual(index.searchLexical(["romance", "friendship"], 10), result.hits);
  });

  it("retrieves item neighbours with weighted feature overlap", () => {
    const unrelatedProfiles = Array.from({ length: 24 }, (_, index) =>
      makeProfile(
        createCanonicalAnimeId(`01JINDEX${String(index + 100).padStart(4, "0")}`),
        `Unrelated Action ${index}`,
        "An unrelated tactical action story.",
        ["action-intensity"],
      ),
    );
    const index = new LocalAnimeIndex([...profiles, ...unrelatedProfiles]);
    const result = index.searchSimilarWithDiagnostics([ids[0]], 10);
    assert.deepEqual(result.hits.map((hit) => hit.canonicalId), [ids[2]]);
    assert.ok(result.hits[0].score > 0);
    assert.equal(result.diagnostics.indexProfileCount, 27);
    assert.equal(result.diagnostics.featurePostingVisitCount, 4);
    assert.equal(result.diagnostics.candidateProfileCount, 1);
    assert.deepEqual(index.searchSimilar([ids[0]], 10), result.hits);
  });

  it("preserves weighted Jaccard scores for shared and one-sided features", () => {
    const anchor = makeProfile(ids[0], "Anchor", "Anchor synopsis.", ["romance", "humour"]);
    const romanceOnly = makeProfile(ids[1], "Romance", "Romance synopsis.", ["romance"]);
    const humourOnly = makeProfile(ids[2], "Humour", "Humour synopsis.", ["humour"]);
    const index = new LocalAnimeIndex([anchor, romanceOnly, humourOnly]);
    const hits = index.searchSimilar([ids[0]], 10);
    assert.deepEqual(hits.map(hit => hit.canonicalId), [ids[1], ids[2]]);
    assert.ok(Math.abs(hits[0].score - 0.5) < 1e-12);
    assert.ok(Math.abs(hits[1].score - 0.5) < 1e-12);
  });

  it("rejects heuristic-only and categorical feature evidence", () => {
    const heuristic = makeProfile(ids[0], "Title", "Synopsis", ["romance"]);
    const lowTrust: ItemProfile = {
      ...heuristic,
      features: [{
        feature: "romance", dimension: "emotional",
        value: { kind: "scaled", value: 0.9, scale: "0-1" },
        confidence: 0.99, coverage: 0.99, source: "synopsis-rule",
        sourceRef: "regex:romance", observedAt: timestamp, ruleVersion: "regex-v1",
      }],
    };
    const index = new LocalAnimeIndex([lowTrust]);
    assert.equal(index.searchByFeatureTargets([
      { feature: "romance", direction: "prefer", importance: "strong" },
    ], 10).length, 0);
  });

  it("retrieves graph neighbours and omits conflicted relationships", () => {
    const relation = {
      target: ids[1], relation: "sequel" as const,
      source: "AniList", sourceRef: "relation:1", confidence: 0.95,
      observedAt: timestamp, conflict: false,
    };
    const conflicted = {
      target: ids[2], relation: "same-franchise" as const,
      source: "AniList", sourceRef: "relation:2", confidence: 1,
      observedAt: timestamp, conflict: true,
    };
    const index = new LocalAnimeIndex([
      makeProfile(ids[0], "Anchor", "A story.", [], [relation, conflicted]),
      makeProfile(ids[1], "Sequel", "Continuation.", []),
      makeProfile(ids[2], "Uncertain", "Maybe related.", []),
    ]);
    const hits = index.searchRelated([ids[0]]);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].canonicalId, ids[1]);
    assert.deepEqual(hits[0].relationTypes, ["sequel"]);
  });

  it("retrieves graph neighbours from forward and reverse adjacency without scanning unrelated profiles", () => {
    const forward = {
      target: ids[1], relation: "sequel" as const, source: "AniList",
      sourceRef: "relation:forward", confidence: 0.95,
      observedAt: timestamp, conflict: false,
    };
    const reverse = {
      target: ids[0], relation: "prequel" as const, source: "AniList",
      sourceRef: "relation:reverse", confidence: 0.9,
      observedAt: timestamp, conflict: false,
    };
    const unrelatedProfiles = Array.from({ length: 24 }, (_, index) =>
      makeProfile(
        createCanonicalAnimeId(`01JINDEX${String(index + 300).padStart(4, "0")}`),
        `Unrelated ${index}`,
        "No relationship to the anchor.",
        [],
      ),
    );
    const index = new LocalAnimeIndex([
      makeProfile(ids[0], "Anchor", "Anchor synopsis.", [], [forward]),
      makeProfile(ids[1], "Related", "Related synopsis.", [], [reverse]),
      ...unrelatedProfiles,
    ]);
    const result = index.searchRelatedWithDiagnostics([ids[0]]);
    assert.deepEqual(result.hits.map(hit => hit.canonicalId), [ids[1]]);
    assert.deepEqual(result.hits[0].relationTypes, ["sequel", "prequel"]);
    assert.deepEqual(result.hits[0].evidenceRefs, ["relation:forward", "relation:reverse"]);
    assert.equal(result.diagnostics.indexProfileCount, 26);
    assert.equal(result.diagnostics.relationshipEdgeVisitCount, 2);
    assert.equal(result.diagnostics.candidateProfileCount, 1);
    assert.deepEqual(index.searchRelated([ids[0]]), result.hits);
  });

  it("rejects duplicate canonical profiles and invalid limits", () => {
    assert.throws(() => new LocalAnimeIndex([profiles[0], profiles[0]]));
    const index = new LocalAnimeIndex(profiles);
    assert.throws(() => index.searchLexical(["romance"], 0));
  });
});
