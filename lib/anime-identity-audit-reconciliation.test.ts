import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  type IdentityAssignment,
} from "./domain/anime-identity.ts";
import type { AnimeIdentityRepository } from "./anime-identity-repository.ts";
import { createAniListBenchmarkSnapshot, type AniListBenchmarkMedia } from "./anilist-benchmark-snapshot.ts";
import { createAnimeIdentityAudit } from "./anime-identity-audit.ts";
import { reconcileAnimeIdentityAudit } from "./anime-identity-audit-reconciliation.ts";

function media(id: number, idMal: number | null): AniListBenchmarkMedia {
  return {
    id, idMal, title: { userPreferred: `Anime ${id}`, english: null, romaji: null, native: null },
    format: "TV", status: "FINISHED", season: null, seasonYear: null, startDate: { year: 2020 },
    episodes: 12, duration: 24, genres: ["Action"], averageScore: 80, popularity: 100,
    favourites: 10, isAdult: false, tags: [], relations: { edges: [] },
    siteUrl: `https://anilist.co/anime/${id}`, updatedAt: 1_700_000_000,
  };
}

function makeAudit() {
  const snapshot = createAniListBenchmarkSnapshot({
    capturedAt: "2026-12-15T00:00:00.000Z",
    pagesPerSliceLimit: 1,
    slices: [{
      id: "reconciliation-fixture", sort: "POPULARITY_DESC", perPage: 50,
      pagesRequested: 1, pagesFetched: 1, hasNextPage: false,
      records: [media(10, 100), media(20, 200), media(30, null)],
    }],
  });
  return createAnimeIdentityAudit({ snapshot, generatedAt: "2026-12-15T01:00:00.000Z" });
}

class FakeRepository implements AnimeIdentityRepository {
  readonly assignments: readonly IdentityAssignment[];
  revision = 12;
  readCount = 0;
  writeCount = 0;
  requested: string[] = [];

  constructor(assignments: readonly IdentityAssignment[] = []) {
    this.assignments = assignments;
  }

  async readAssignments(identifiers: readonly { provider: string; id: string }[]) {
    this.readCount += 1;
    this.requested = identifiers.map(item => `${item.provider}:${item.id}`);
    const requested = new Set(this.requested);
    return {
      revision: this.revision,
      assignments: this.assignments.filter(item => requested.has(`${item.identifier.provider}:${item.identifier.id}`)),
    };
  }
  async readResolvedIdentities() { return { revision: this.revision, assignments: [], identities: [] }; }
  async readByCanonicalId() { return null; }
  async readByIdentifier() { return null; }
  async commitResolved() { this.writeCount += 1; return { revision: this.revision + 1 }; }
}

const mal100 = createProviderIdentifier("mal", 100);
const mal200 = createProviderIdentifier("mal", 200);
const anilist10 = createProviderIdentifier("anilist", 10);
const anilist20 = createProviderIdentifier("anilist", 20);
const canonicalA = createCanonicalAnimeId("01JRECONCILIATIONA");
const canonicalB = createCanonicalAnimeId("01JRECONCILIATIONB");

describe("read-only identity audit reconciliation", () => {
  it("classifies unassigned mappings and provider-only records without writes or ID minting", async () => {
    const repository = new FakeRepository();
    const result = await reconcileAnimeIdentityAudit(makeAudit(), repository);
    assert.equal(result.repositoryRevision, 12);
    assert.equal(result.summary.crossProviderUnassigned, 2);
    assert.equal(result.summary.providerOnlyUnassigned, 1);
    assert.deepEqual(result.safety, { databaseWrites: 0, canonicalIdsMinted: 0 });
    assert.equal(repository.readCount, 1);
    assert.equal(repository.writeCount, 0);
    assert.deepEqual(repository.requested.sort(), ["anilist:10", "anilist:20", "anilist:30", "mal:100", "mal:200"]);
  });

  it("identifies a mapping that can attach to an existing canonical entity", async () => {
    const repository = new FakeRepository([{ identifier: anilist10, canonicalId: canonicalA }]);
    const result = await reconcileAnimeIdentityAudit(makeAudit(), repository);
    const decision = result.decisions.find(item => item.kind === "cross-provider" && item.anilistId === 10);
    assert.equal(decision?.kind, "cross-provider");
    if (decision?.kind !== "cross-provider") return;
    assert.equal(decision.disposition, "attach-to-existing");
    assert.equal(decision.canonicalId, canonicalA);
    assert.deepEqual(decision.missingIdentifiers, [mal100]);
    assert.equal(repository.writeCount, 0);
  });

  it("recognises aliases that are already linked to the same canonical ID", async () => {
    const repository = new FakeRepository([
      { identifier: anilist10, canonicalId: canonicalA },
      { identifier: mal100, canonicalId: canonicalA },
    ]);
    const result = await reconcileAnimeIdentityAudit(makeAudit(), repository);
    const decision = result.decisions.find(item => item.kind === "cross-provider" && item.anilistId === 10);
    assert.equal(decision?.kind, "cross-provider");
    if (decision?.kind !== "cross-provider") return;
    assert.equal(decision.disposition, "already-linked");
    assert.equal(decision.canonicalId, canonicalA);
  });

  it("marks existing assignments to different canonical IDs as conflicts", async () => {
    const repository = new FakeRepository([
      { identifier: anilist10, canonicalId: canonicalA },
      { identifier: mal100, canonicalId: canonicalB },
    ]);
    const result = await reconcileAnimeIdentityAudit(makeAudit(), repository);
    const decision = result.decisions.find(item => item.kind === "cross-provider" && item.anilistId === 10);
    assert.equal(decision?.kind, "cross-provider");
    if (decision?.kind !== "cross-provider") return;
    assert.equal(decision.disposition, "conflict");
    assert.equal(result.summary.crossProviderConflicts, 1);
  });

  it("reports existing provider-only identities without trying to merge them", async () => {
    const repository = new FakeRepository([{ identifier: createProviderIdentifier("anilist", 30), canonicalId: canonicalB }]);
    const result = await reconcileAnimeIdentityAudit(makeAudit(), repository);
    const decision = result.decisions.find(item => item.kind === "provider-only");
    assert.equal(decision?.kind, "provider-only");
    if (decision?.kind !== "provider-only") return;
    assert.equal(decision.disposition, "already-assigned");
    assert.equal(decision.canonicalId, canonicalB);
  });

  it("rejects an audit whose safety metadata no longer describes a dry run", async () => {
    const audit = { ...makeAudit(), safety: { databaseWrites: 1 as 0, canonicalIdsMinted: 0 as 0, benchmarkEntityIdsUsed: false as false } };
    await assert.rejects(
      reconcileAnimeIdentityAudit(audit, new FakeRepository()),
      /safe schema-v1 dry-run/,
    );
  });
});
