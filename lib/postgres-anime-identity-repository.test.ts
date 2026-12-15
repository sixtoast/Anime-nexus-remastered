import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Pool } from "pg";
import {
  createCanonicalAnimeId,
  createIdentityMappingEvidence,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import {
  AnimeIdentityAssignmentConflictError,
  AnimeIdentityRevisionConflictError,
} from "./anime-identity-repository.ts";
import { PostgresAnimeIdentityRepository } from "./postgres-anime-identity-repository.ts";

class FakeClient {
  readonly queries: string[] = [];
  revision = 0;
  existingRows: Array<{ provider: string; provider_id: string; canonical_id: string }> = [];
  aliasRows: Array<{ provider: string; provider_id: string; canonical_id: string }> = [];
  entityRows: Array<{ canonical_id: string; mapping_status: "provider-only" | "cross-provider-verified"; evidence: unknown }> = [];
  released = false;

  async query(sql: string): Promise<{ rows: Array<Record<string, unknown>> }> {
    const normalized = sql.trim().replace(/\s+/g, " ").toUpperCase();
    this.queries.push(normalized);
    if (normalized.includes("SELECT REVISION::TEXT AS REVISION")) {
      return { rows: [{ revision: String(this.revision) }] };
    }
    if (normalized.startsWith("SELECT CANONICAL_ID, MAPPING_STATUS, EVIDENCE")) {
      return { rows: this.entityRows };
    }
    if (normalized.startsWith("SELECT PROVIDER, PROVIDER_ID, CANONICAL_ID")) {
      return { rows: normalized.includes("WHERE CANONICAL_ID = ANY")
        ? this.aliasRows
        : this.existingRows };
    }
    if (normalized.startsWith("UPDATE ANIME_IDENTITY_REPOSITORY_STATE")) {
      this.revision += 1;
      return { rows: [{ revision: String(this.revision) }] };
    }
    return { rows: [] };
  }

  release(): void {
    this.released = true;
  }
}

class FakePool {
  readonly client = new FakeClient();
  async connect(): Promise<FakeClient> { return this.client; }
  async end(): Promise<void> {}
}

const mal = createProviderIdentifier("mal", "100");
const anilist = createProviderIdentifier("anilist", "200");
const canonical = createCanonicalAnimeId("01JPOSTGRESIDENTITY1");
const otherCanonical = createCanonicalAnimeId("01JPOSTGRESIDENTITY2");
const crossProviderEvidence = createIdentityMappingEvidence({
  source: mal,
  target: anilist,
  method: "provider-cross-reference",
  confidence: 0.99,
  observedAt: "2026-12-15T12:00:00.000Z",
});

function identity() {
  return createResolvedAnimeIdentity({
    canonicalId: canonical,
    identifiers: [mal],
    mappingStatus: "provider-only",
  });
}

describe("PostgreSQL canonical anime identity repository", () => {
  it("reads a revision and exact provider identifier assignments in one read transaction", async () => {
    const pool = new FakePool();
    pool.client.existingRows = [{ provider: "mal", provider_id: "100", canonical_id: canonical }];
    const repository = new PostgresAnimeIdentityRepository({ pool: pool as unknown as Pool });

    const snapshot = await repository.readAssignments([mal, anilist]);
    assert.equal(snapshot.revision, 0);
    assert.deepEqual(snapshot.assignments, [{ identifier: mal, canonicalId: canonical }]);
    assert.match(pool.client.queries[0], /^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
    assert.match(pool.client.queries.at(-1)!, /^COMMIT/);
    assert.equal(pool.client.released, true);
  });

  it("hydrates complete canonical identities for a provider batch in one consistent read", async () => {
    const pool = new FakePool();
    pool.client.existingRows = [
      { provider: "mal", provider_id: "100", canonical_id: canonical },
      { provider: "anilist", provider_id: "200", canonical_id: canonical },
    ];
    pool.client.entityRows = [{
      canonical_id: canonical,
      mapping_status: "cross-provider-verified",
      evidence: [crossProviderEvidence],
    }];
    pool.client.aliasRows = [
      { provider: "mal", provider_id: "100", canonical_id: canonical },
      { provider: "anilist", provider_id: "200", canonical_id: canonical },
    ];
    const repository = new PostgresAnimeIdentityRepository({ pool: pool as unknown as Pool });

    const result = await repository.readResolvedIdentities([mal, anilist]);
    assert.equal(result.revision, 0);
    assert.equal(result.assignments.length, 2);
    assert.equal(result.identities.length, 1);
    assert.equal(result.identities[0].canonicalId, canonical);
    assert.equal(result.identities[0].mappingStatus, "cross-provider-verified");
    assert.deepEqual(result.identities[0].identifiers.map(item => item.provider).sort(), ["anilist", "mal"]);
    assert.match(pool.client.queries[0], /^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
    assert.equal(pool.client.queries.at(-1), "COMMIT");
    assert.equal(pool.client.released, true);
  });

  it("rejects assignments whose canonical entity is missing from the same snapshot", async () => {
    const pool = new FakePool();
    pool.client.existingRows = [{ provider: "mal", provider_id: "100", canonical_id: canonical }];
    const repository = new PostgresAnimeIdentityRepository({ pool: pool as unknown as Pool });

    await assert.rejects(repository.readResolvedIdentities([mal]), /missing canonical identity/);
    assert.equal(pool.client.queries.at(-1), "ROLLBACK");
  });

  it("rejects duplicate identifiers before opening a database connection", async () => {
    const pool = new FakePool();
    const repository = new PostgresAnimeIdentityRepository({ pool: pool as unknown as Pool });
    await assert.rejects(repository.readAssignments([mal, mal]), /duplicate provider identifiers/i);
    assert.equal(pool.client.queries.length, 0);
  });

  it("commits entity, aliases and revision inside one transaction", async () => {
    const pool = new FakePool();
    const repository = new PostgresAnimeIdentityRepository({ pool: pool as unknown as Pool });
    const result = await repository.commitResolved(identity(), 0);

    assert.deepEqual(result, { revision: 1 });
    const statements = pool.client.queries;
    assert.match(statements[0], /^BEGIN$/);
    assert.ok(statements.some(query => query.startsWith("INSERT INTO ANIME_IDENTITY_ENTITIES")));
    assert.equal(statements.filter(query => query.startsWith("INSERT INTO ANIME_IDENTITY_PROVIDER_IDENTIFIERS")).length, 1);
    assert.ok(statements.some(query => query.startsWith("UPDATE ANIME_IDENTITY_REPOSITORY_STATE")));
    assert.equal(statements.at(-1), "COMMIT");
    assert.equal(pool.client.released, true);
  });

  it("rejects stale revisions before writing any identity data", async () => {
    const pool = new FakePool();
    pool.client.revision = 7;
    const repository = new PostgresAnimeIdentityRepository({ pool: pool as unknown as Pool });

    await assert.rejects(repository.commitResolved(identity(), 6), error =>
      error instanceof AnimeIdentityRevisionConflictError &&
      error.expectedRevision === 6 &&
      error.actualRevision === 7,
    );
    assert.equal(pool.client.queries.some(query => query.startsWith("INSERT INTO ANIME_IDENTITY_ENTITIES")), false);
    assert.equal(pool.client.queries.at(-1), "ROLLBACK");
  });

  it("rejects a provider alias already assigned to another canonical ID", async () => {
    const pool = new FakePool();
    pool.client.existingRows = [{ provider: "mal", provider_id: "100", canonical_id: otherCanonical }];
    const repository = new PostgresAnimeIdentityRepository({ pool: pool as unknown as Pool });

    await assert.rejects(repository.commitResolved(identity(), 0), error =>
      error instanceof AnimeIdentityAssignmentConflictError &&
      error.existingCanonicalId === otherCanonical &&
      error.requestedCanonicalId === canonical,
    );
    assert.equal(pool.client.queries.some(query => query.startsWith("INSERT INTO ANIME_IDENTITY_ENTITIES")), false);
    assert.equal(pool.client.queries.at(-1), "ROLLBACK");
  });
});
