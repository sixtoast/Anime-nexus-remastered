import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createAniListBenchmarkSnapshot,
  type AniListBenchmarkMedia,
} from "./anilist-benchmark-snapshot.ts";
import { createAnimeIdentityAudit } from "./anime-identity-audit.ts";

function media(id: number, idMal: number | null, title: string): AniListBenchmarkMedia {
  return {
    id,
    idMal,
    title: { userPreferred: title, english: title, romaji: null, native: null },
    format: "TV",
    status: "FINISHED",
    season: null,
    seasonYear: null,
    startDate: { year: 2020 },
    episodes: 12,
    duration: 24,
    genres: ["Action"],
    averageScore: 80,
    popularity: 1000,
    favourites: 50,
    isAdult: false,
    tags: [],
    relations: { edges: [] },
    siteUrl: `https://anilist.co/anime/${id}`,
    updatedAt: 1_700_000_000,
  };
}

function snapshot(records: readonly AniListBenchmarkMedia[]) {
  return createAniListBenchmarkSnapshot({
    capturedAt: "2026-12-15T00:00:00.000Z",
    pagesPerSliceLimit: 1,
    slices: [{
      id: "identity-audit-fixture",
      sort: "POPULARITY_DESC",
      perPage: 50,
      pagesRequested: 1,
      pagesFetched: 1,
      hasNextPage: false,
      records,
    }],
  });
}

const generatedAt = "2026-12-15T01:00:00.000Z";

describe("AniList production identity dry-run audit", () => {
  it("proposes explicit cross-provider evidence for unique MAL IDs only", () => {
    const audit = createAnimeIdentityAudit({
      snapshot: snapshot([media(10, 100, "Alpha"), media(20, 200, "Beta")]),
      generatedAt,
    });
    assert.equal(audit.summary.crossProviderCandidates, 2);
    assert.equal(audit.proposals.length, 2);
    assert.equal(audit.proposals[0]?.evidence[0]?.method, "provider-cross-reference");
    assert.equal(audit.proposals[0]?.evidence[0]?.confidence, 1);
    assert.equal(audit.proposals[0]?.identifiers[0]?.provider, "anilist");
    assert.equal(audit.proposals[0]?.identifiers[1]?.provider, "mal");
  });

  it("marks every AniList record sharing a MAL ID as conflicted and proposes neither", () => {
    const audit = createAnimeIdentityAudit({
      snapshot: snapshot([media(10, 100, "Alpha"), media(20, 100, "Beta"), media(30, 300, "Gamma")]),
      generatedAt,
    });
    assert.equal(audit.summary.duplicateMalIds, 1);
    assert.equal(audit.summary.conflictedRecords, 2);
    assert.deepEqual(
      audit.records.filter(record => record.reason === "duplicate-mal-id").map(record => record.anilistId),
      [10, 20],
    );
    assert.deepEqual(audit.proposals.map(proposal => proposal.anilistId), [30]);
    const conflict = audit.conflicts.find(item => item.reason === "duplicate-mal-id");
    assert.deepEqual(conflict?.anilistIds, [10, 20]);
  });

  it("retains provider-only records when MAL cross-reference is absent", () => {
    const audit = createAnimeIdentityAudit({
      snapshot: snapshot([media(10, null, "Alpha")]),
      generatedAt,
    });
    assert.equal(audit.summary.providerOnlyRecords, 1);
    assert.equal(audit.records[0]?.decision, "provider-only");
    assert.equal(audit.proposals.length, 0);
  });

  it("rejects invalid MAL IDs without creating provider identifiers", () => {
    const audit = createAnimeIdentityAudit({
      snapshot: snapshot([media(10, 0, "Invalid")]),
      generatedAt,
    });
    assert.equal(audit.summary.invalidMalIds, 1);
    assert.equal(audit.records[0]?.decision, "conflict");
    assert.equal(audit.records[0]?.reason, "invalid-mal-id");
    assert.equal(audit.proposals.length, 0);
  });

  it("never mints canonical IDs or uses benchmark entity IDs as production identities", () => {
    const audit = createAnimeIdentityAudit({
      snapshot: snapshot([media(10, 100, "Alpha")]),
      generatedAt,
    });
    assert.deepEqual(audit.safety, {
      databaseWrites: 0,
      canonicalIdsMinted: 0,
      benchmarkEntityIdsUsed: false,
    });
    assert.equal(JSON.stringify(audit).includes("\"benchmarkEntityId\""), false);
    assert.equal(audit.auditId, createAnimeIdentityAudit({
      snapshot: snapshot([media(10, 100, "Alpha")]),
      generatedAt: "2026-12-16T01:00:00.000Z",
    }).auditId);
  });

  it("rejects non-canonical audit timestamps", () => {
    assert.throws(
      () => createAnimeIdentityAudit({
        snapshot: snapshot([media(10, 100, "Alpha")]),
        generatedAt: "yesterday",
      }),
      /canonical ISO timestamp/,
    );
  });
});
