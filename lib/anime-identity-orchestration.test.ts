import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanonicalAnimeId,
  createIdentityMappingEvidence,
  createProviderIdentifier,
  type IdentityAssignment,
  type IdentityMappingEvidence,
} from "./domain/anime-identity.ts";
import {
  AnimeIdentityAssignmentConflictError,
  AnimeIdentityRevisionConflictError,
  type AnimeIdentityRepository,
} from "./anime-identity-repository.ts";
import { resolveAndPersistAnimeIdentity } from "./anime-identity-orchestration.ts";

const mal = createProviderIdentifier("mal", "100");
const anilist = createProviderIdentifier("anilist", "200");
const canonicalA = createCanonicalAnimeId("01JORCHESTRATIONA1");
const canonicalB = createCanonicalAnimeId("01JORCHESTRATIONB1");
const crossReference = createIdentityMappingEvidence({
  source: mal,
  target: anilist,
  method: "provider-cross-reference",
  confidence: 0.99,
  observedAt: "2026-12-15T00:00:00.000Z",
});

class FakeRepository implements AnimeIdentityRepository {
  snapshots: Array<{ revision: number; assignments: readonly IdentityAssignment[] }> = [
    { revision: 0, assignments: [] },
  ];
  commits: Array<{ canonicalId: string; expectedRevision: number }> = [];
  commitErrors: Error[] = [];
  requested: string[][] = [];

  async readAssignments(identifiers: readonly { provider: string; id: string }[]) {
    this.requested.push(identifiers.map(item => `${item.provider}:${item.id}`));
    return this.snapshots.shift() ?? { revision: 0, assignments: [] };
  }
  async readResolvedIdentities() { return { revision: 0, assignments: [], identities: [] }; }
  async readByCanonicalId() { return null; }
  async readByIdentifier() { return null; }
  async commitResolved(identity: Parameters<AnimeIdentityRepository["commitResolved"]>[0], expectedRevision: number) {
    this.commits.push({ canonicalId: identity.canonicalId, expectedRevision });
    const error = this.commitErrors.shift();
    if (error) throw error;
    return { revision: expectedRevision + 1 };
  }
}

describe("canonical anime identity resolution orchestration", () => {
  it("creates and persists a provider-only identity when no assignment exists", async () => {
    const repository = new FakeRepository();
    const result = await resolveAndPersistAnimeIdentity({ repository, observed: mal, evidence: [] });

    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.disposition, "created-provider-only");
    assert.equal(result.persisted, true);
    assert.equal(result.attempts, 1);
    assert.equal(repository.commits.length, 1);
    assert.match(result.identity.canonicalId, /^anime:/);
  });

  it("reuses an existing assignment without writing another revision", async () => {
    const repository = new FakeRepository();
    repository.snapshots = [{ revision: 4, assignments: [{ identifier: mal, canonicalId: canonicalA }] }];

    const result = await resolveAndPersistAnimeIdentity({ repository, observed: mal, evidence: [] });
    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.disposition, "matched-existing");
    assert.equal(result.identity.canonicalId, canonicalA);
    assert.equal(result.persisted, false);
    assert.equal(repository.commits.length, 0);
  });

  it("persists verified cross-provider aliases as one identity", async () => {
    const repository = new FakeRepository();
    const result = await resolveAndPersistAnimeIdentity({
      repository,
      observed: mal,
      evidence: [crossReference],
    });

    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.disposition, "created-cross-provider");
    assert.equal(result.identity.mappingStatus, "cross-provider-verified");
    assert.deepEqual(result.identity.identifiers.map(item => item.provider).sort(), ["anilist", "mal"]);
    assert.equal(repository.commits.length, 1);
  });

  it("returns conflicts when authoritative evidence joins different existing canonical IDs", async () => {
    const repository = new FakeRepository();
    repository.snapshots = [{
      revision: 8,
      assignments: [
        { identifier: mal, canonicalId: canonicalA },
        { identifier: anilist, canonicalId: canonicalB },
      ],
    }];

    const result = await resolveAndPersistAnimeIdentity({
      repository,
      observed: mal,
      evidence: [crossReference],
    });
    assert.equal(result.status, "conflicted");
    assert.equal(result.persisted, false);
    assert.equal(repository.commits.length, 0);
  });

  it("re-reads and retries after a stale revision", async () => {
    const repository = new FakeRepository();
    repository.snapshots = [
      { revision: 2, assignments: [] },
      { revision: 3, assignments: [] },
    ];
    repository.commitErrors = [new AnimeIdentityRevisionConflictError(2, 3)];

    const result = await resolveAndPersistAnimeIdentity({ repository, observed: mal, evidence: [] });
    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.attempts, 2);
    assert.equal(result.persisted, true);
    assert.deepEqual(repository.commits.map(item => item.expectedRevision), [2, 3]);
  });

  it("re-reads after a concurrent alias assignment and adopts the winning canonical ID", async () => {
    const repository = new FakeRepository();
    repository.snapshots = [
      { revision: 0, assignments: [] },
      { revision: 1, assignments: [{ identifier: mal, canonicalId: canonicalB }] },
    ];
    repository.commitErrors = [
      new AnimeIdentityAssignmentConflictError(mal, canonicalB, canonicalA),
    ];

    const result = await resolveAndPersistAnimeIdentity({ repository, observed: mal, evidence: [] });
    assert.equal(result.status, "resolved");
    if (result.status !== "resolved") return;
    assert.equal(result.identity.canonicalId, canonicalB);
    assert.equal(result.disposition, "matched-existing");
    assert.equal(result.persisted, false);
    assert.equal(result.attempts, 2);
  });

  it("deduplicates provider identifiers collected from repeated evidence edges", async () => {
    const repository = new FakeRepository();
    const duplicateEvidence: IdentityMappingEvidence[] = [crossReference, crossReference];
    await resolveAndPersistAnimeIdentity({ repository, observed: mal, evidence: duplicateEvidence });
    assert.deepEqual(repository.requested[0].sort(), ["anilist:200", "mal:100"]);
  });

  it("rejects an unbounded retry configuration", async () => {
    const repository = new FakeRepository();
    await assert.rejects(
      resolveAndPersistAnimeIdentity({ repository, observed: mal, evidence: [], maxAttempts: 6 }),
      /between 1 and 5/,
    );
    assert.equal(repository.requested.length, 0);
  });
});
