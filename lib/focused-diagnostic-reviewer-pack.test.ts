import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createFocusedDiagnosticReviewerPack } from "./focused-diagnostic-reviewer-pack.ts";

const query = {
  queryId: "for-you-fantasy-progression",
  task: "for_you",
  intentText: "Recommend fantasy adventures with meaningful character growth.",
  sliceLabels: ["fantasy", "adventure"],
  asOfDate: "2026-12-16",
  anchorEntityIds: [],
};

function fixture() {
  const ids = Array.from({ length: 100 }, (_, index) =>
    `anime:bench-anilist-${index.toString().padStart(4, "0")}`,
  );
  const candidates = ids.map((candidateEntityId, index) => ({
    candidateEntityId,
    title: `Candidate ${index}`,
    titleVariants: { english: `Candidate ${index}`, romaji: null, native: null },
    format: "TV",
    status: "FINISHED",
    releaseYear: 2020 + (index % 5),
    episodes: 12,
    episodeDurationMinutes: 24,
    genres: ["Fantasy"],
    privateScore: index / 100,
    synopsis: "Private raw synopsis must not be copied.",
  }));
  const sourceReviewerPool = {
    schemaVersion: 1,
    benchmarkId: "anime-nexus-query-suite-v1",
    catalogueSnapshotId: "anilist-test-snapshot-v2",
    query,
    blindReview: true,
    candidates,
    anchors: [],
  };
  const diagnosticReport = {
    schemaVersion: 2,
    reportVersion: "fantasy-progression-diagnostic-report-v2",
    queryId: query.queryId,
    catalogueSnapshotId: sourceReviewerPool.catalogueSnapshotId,
    ranking: {
      topCandidates: ids.slice(0, 30).map(candidateId => ({ candidateId, relevanceScore: 0.9 })),
      bottomCandidates: ids.slice(70, 100).map(candidateId => ({ candidateId, relevanceScore: 0.1 })),
      topBottomOverlapIds: [],
    },
  };
  return { sourceReviewerPool, diagnosticReport, selectedIds: [...ids.slice(0, 30), ...ids.slice(70, 100)] };
}

describe("focused diagnostic reviewer pack", () => {
  it("creates a shuffled, blinded 60-candidate pack with no ranking or synopsis leakage", () => {
    const { sourceReviewerPool, diagnosticReport, selectedIds } = fixture();
    const result = createFocusedDiagnosticReviewerPack({ sourceReviewerPool, diagnosticReport });
    const reviewerIds = result.reviewerPool.candidates.map(candidate => candidate.candidateEntityId);

    assert.equal(result.reviewerPool.candidates.length, 60);
    assert.equal(new Set(reviewerIds).size, 60);
    assert.deepEqual(new Set(reviewerIds), new Set(selectedIds));
    assert.notDeepEqual(reviewerIds, selectedIds);
    assert.deepEqual(
      result.reviewTemplate.candidateRatings.map(rating => rating.candidateEntityId),
      reviewerIds,
    );
    assert.equal(result.reviewerPool.blindReview, true);
    assert.equal(result.reviewerPool.diagnosticOnly, true);
    assert.equal(result.reviewTemplate.diagnosticOnly, true);
    assert.equal(result.reviewTemplate.purpose, "focused-diagnostic-only-not-for-recall-metrics");

    const allowedKeys = [
      "candidateEntityId",
      "title",
      "titleVariants",
      "format",
      "status",
      "releaseYear",
      "episodes",
      "episodeDurationMinutes",
      "genres",
    ].sort();
    for (const candidate of result.reviewerPool.candidates) {
      assert.deepEqual(Object.keys(candidate).sort(), allowedKeys);
      assert.equal("privateScore" in candidate, false);
      assert.equal("synopsis" in candidate, false);
      assert.equal("rank" in candidate, false);
    }
    assert.ok(result.reviewTemplate.candidateRatings.every(rating =>
      rating.relevanceScore === null && rating.hardConstraintFit === null,
    ));
  });

  it("is deterministic for the same benchmark and snapshot", () => {
    const { sourceReviewerPool, diagnosticReport } = fixture();
    const first = createFocusedDiagnosticReviewerPack({ sourceReviewerPool, diagnosticReport });
    const second = createFocusedDiagnosticReviewerPack({ sourceReviewerPool, diagnosticReport });
    assert.deepEqual(
      first.reviewerPool.candidates.map(candidate => candidate.candidateEntityId),
      second.reviewerPool.candidates.map(candidate => candidate.candidateEntityId),
    );
  });

  it("rejects overlapping top and bottom sets", () => {
    const { sourceReviewerPool, diagnosticReport } = fixture();
    const overlap = {
      ...diagnosticReport,
      ranking: {
        ...diagnosticReport.ranking,
        bottomCandidates: diagnosticReport.ranking.bottomCandidates.map((candidate, index) =>
          index === 0 ? { candidateId: diagnosticReport.ranking.topCandidates[0].candidateId } : candidate,
        ),
        topBottomOverlapIds: [diagnosticReport.ranking.topCandidates[0].candidateId],
      },
    };
    assert.throws(() => createFocusedDiagnosticReviewerPack({
      sourceReviewerPool,
      diagnosticReport: overlap,
    }), /must not overlap/);
  });

  it("rejects a missing candidate and a snapshot mismatch", () => {
    const { sourceReviewerPool, diagnosticReport } = fixture();
    const missing = {
      ...sourceReviewerPool,
      candidates: sourceReviewerPool.candidates.filter(candidate =>
        candidate.candidateEntityId !== diagnosticReport.ranking.topCandidates[0].candidateId,
      ),
    };
    assert.throws(() => createFocusedDiagnosticReviewerPack({
      sourceReviewerPool: missing,
      diagnosticReport,
    }), /missing from the blinded pool/);
    assert.throws(() => createFocusedDiagnosticReviewerPack({
      sourceReviewerPool: { ...sourceReviewerPool, catalogueSnapshotId: "different-snapshot" },
      diagnosticReport,
    }), /snapshot IDs must match/);
  });
});
