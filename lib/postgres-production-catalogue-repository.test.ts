import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Pool } from "pg";
import type { AnimeDetailRecord } from "./anime-catalogue.ts";
import {
  createCanonicalAnimeId,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import {
  buildProductionCatalogueSnapshot,
  type ProductionCatalogueSnapshot,
} from "./production-catalogue-snapshot.ts";
import {
  CatalogueActiveGenerationConflictError,
  CatalogueGenerationNotFoundError,
  CatalogueGenerationRevisionMismatchError,
  CatalogueIdentityRevisionConflictError,
  PostgresProductionCatalogueRepository,
} from "./postgres-production-catalogue-repository.ts";

const fetchedAt = "2026-12-15T12:00:00.000Z";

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

function record(id: number, title = `Anime ${id}`): AnimeDetailRecord {
  return {
    identity: {
      canonicalId: null,
      anilistId: id,
      malId: null,
      providerIdentifiers: [createProviderIdentifier("anilist", id)],
      mappingEvidence: [],
      mappingStatus: "provider-only",
    },
    titles: { preferred: fact(title), english: fact(title), romaji: fact(null), native: fact(null) },
    synopsis: fact("A test synopsis."),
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
    adult: fact(false),
    providerCoverAccent: fact(null),
    trailer: fact(null),
    relations: fact([]),
    recommendations: fact([]),
    sourceUrl: `https://anilist.co/anime/${id}`,
    fetchedAt,
    providerUpdatedAt: null,
  };
}

function snapshot(input: {
  id?: number;
  title?: string;
  identityRevision?: number;
  createdAt?: string;
} = {}): ProductionCatalogueSnapshot {
  const id = input.id ?? 1;
  return buildProductionCatalogueSnapshot({
    records: [record(id, input.title)],
    identitiesByAniListId: new Map([[
      id,
      createResolvedAnimeIdentity({
        canonicalId: createCanonicalAnimeId(`production-catalogue-${String(id).padStart(4, "0")}`),
        identifiers: [createProviderIdentifier("anilist", id)],
        mappingStatus: "provider-only",
      }),
    ]]),
    identityRevision: input.identityRevision ?? 4,
    createdAt: input.createdAt ?? fetchedAt,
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

interface StoredRow {
  generation_id: string;
  identity_revision: string;
  profile_count: number;
  content_sha256: string;
  payload: unknown;
  created_at: string;
}

class FakeClient {
  readonly queries: string[] = [];
  readonly generations = new Map<string, StoredRow>();
  identityRevision = 4;
  active = {
    generation_id: null as string | null,
    identity_revision: null as string | null,
    activation_version: "0",
    activated_at: null as string | null,
  };
  released = false;

  async query(sql: string, values: unknown[] = []): Promise<{ rows: Array<Record<string, unknown>> }> {
    const normalized = sql.trim().replace(/\s+/g, " ").toUpperCase();
    this.queries.push(normalized);

    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(normalized)) return { rows: [] };

    if (normalized.startsWith("INSERT INTO RECOMMENDATION_CATALOGUE_GENERATIONS")) {
      const [generationId, schemaVersion, identityRevision, profileCount, hash, payload, createdAt] = values;
      if (!this.generations.has(String(generationId))) {
        this.generations.set(String(generationId), {
          generation_id: String(generationId),
          identity_revision: String(identityRevision),
          profile_count: Number(profileCount),
          content_sha256: String(hash),
          payload: JSON.parse(String(payload)),
          created_at: String(createdAt),
        });
      }
      return { rows: [] };
    }

    if (normalized.includes("FROM RECOMMENDATION_CATALOGUE_GENERATIONS") &&
        normalized.includes("WHERE GENERATION_ID = $1")) {
      const row = this.generations.get(String(values[0]));
      return { rows: row ? [row as unknown as Record<string, unknown>] : [] };
    }

    if (normalized.includes("FROM ANIME_IDENTITY_REPOSITORY_STATE")) {
      return { rows: [{ revision: String(this.identityRevision) }] };
    }

    if (normalized.includes("FROM RECOMMENDATION_CATALOGUE_ACTIVE_GENERATION")) {
      return { rows: [{ ...this.active }] };
    }

    if (normalized.startsWith("UPDATE RECOMMENDATION_CATALOGUE_ACTIVE_GENERATION")) {
      const [generationId, identityRevision, expectedActiveId] = values;
      if (this.active.generation_id !== expectedActiveId) return { rows: [] };
      this.active = {
        generation_id: String(generationId),
        identity_revision: String(identityRevision),
        activation_version: String(Number(this.active.activation_version) + 1),
        activated_at: "2026-12-15T13:00:00.000Z",
      };
      return { rows: [{ ...this.active }] };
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
  async query(sql: string, values: unknown[] = []) {
    return this.client.query(sql, values);
  }
  async end(): Promise<void> {}
}

function repository(pool: FakePool): PostgresProductionCatalogueRepository {
  return new PostgresProductionCatalogueRepository({ pool: pool as unknown as Pool });
}

describe("PostgreSQL persistent production catalogue generations", () => {
  it("persists validated immutable generations and reads them back through hash validation", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();

    const saved = await store.persistGeneration(built);
    const loaded = await store.readGeneration(built.generationId);

    assert.equal(saved.generationId, built.generationId);
    assert.equal(loaded?.contentSha256, built.contentSha256);
    assert.equal(loaded?.eligibilityMetadata.length, built.profileCount);
    assert.deepEqual(loaded?.eligibilityMetadata, built.eligibilityMetadata);
    assert.ok(Object.isFrozen(loaded));
    assert.ok(pool.client.queries.includes("COMMIT"));
    assert.equal(pool.client.released, true);
  });

  it("makes content-addressed writes idempotent and preserves the first stored timestamp", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const first = snapshot({ createdAt: fetchedAt });
    const second = snapshot({ createdAt: "2026-12-15T14:00:00.000Z" });

    assert.equal(first.generationId, second.generationId);
    const initial = await store.persistGeneration(first);
    const repeated = await store.persistGeneration(second);

    assert.equal(pool.client.generations.size, 1);
    assert.equal(repeated.createdAt, initial.createdAt);
  });

  it("rejects tampered persisted payloads before returning them", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();
    await store.persistGeneration(built);
    const row = pool.client.generations.get(built.generationId)!;
    const payload = row.payload as Record<string, unknown>;
    row.payload = { ...payload, identityRevision: 99 };

    await assert.rejects(store.readGeneration(built.generationId), /content hash|metadata/);
  });


  it("rejects tampered persisted eligibility facts before returning the generation", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();
    await store.persistGeneration(built);
    const row = pool.client.generations.get(built.generationId)!;
    const payload = JSON.parse(JSON.stringify(row.payload)) as Record<string, unknown>;
    const eligibilityMetadata = payload.eligibilityMetadata as Array<Record<string, unknown>>;
    eligibilityMetadata[0] = {
      ...eligibilityMetadata[0],
      facts: {
        ...(eligibilityMetadata[0].facts as Record<string, unknown>),
        episodes: 999,
      },
    };
    row.payload = { ...payload, eligibilityMetadata };

    await assert.rejects(store.readGeneration(built.generationId), /content hash/);
  });

  it("activates a generation only when both identity revision and active pointer match", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();
    await store.persistGeneration(built);

    const active = await store.activateGeneration({
      generationId: built.generationId,
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    });

    assert.equal(active.generationId, built.generationId);
    assert.equal(active.identityRevision, 4);
    assert.equal(active.activationVersion, 1);
    assert.ok(pool.client.queries.indexOf(
      "SELECT REVISION::TEXT AS REVISION FROM ANIME_IDENTITY_REPOSITORY_STATE WHERE SINGLETON = TRUE FOR SHARE",
    ) < pool.client.queries.indexOf(
      "SELECT GENERATION_ID, IDENTITY_REVISION::TEXT AS IDENTITY_REVISION, ACTIVATION_VERSION::TEXT AS ACTIVATION_VERSION, ACTIVATED_AT::TEXT AS ACTIVATED_AT FROM RECOMMENDATION_CATALOGUE_ACTIVE_GENERATION WHERE SINGLETON = TRUE FOR UPDATE",
    ));
  });

  it("marks an active generation stale when the identity repository advances", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();
    await store.persistGeneration(built);
    await store.activateGeneration({
      generationId: built.generationId,
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    });

    const current = await store.readActiveGeneration();
    assert.equal(current.isCurrent, true);
    assert.equal(current.currentIdentityRevision, 4);

    pool.client.identityRevision = 5;
    const stale = await store.readActiveGeneration();
    assert.equal(stale.generationId, built.generationId);
    assert.equal(stale.identityRevision, 4);
    assert.equal(stale.currentIdentityRevision, 5);
    assert.equal(stale.isCurrent, false);
  });

  it("rejects activation when the caller's expected identity revision is stale", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();
    await store.persistGeneration(built);
    pool.client.identityRevision = 5;

    await assert.rejects(store.activateGeneration({
      generationId: built.generationId,
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    }), error => error instanceof CatalogueIdentityRevisionConflictError);
    assert.equal(pool.client.active.generation_id, null);
    assert.equal(pool.client.queries.at(-1), "ROLLBACK");
  });

  it("rejects compare-and-swap activation when another generation is already active", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();
    await store.persistGeneration(built);
    pool.client.active = {
      generation_id: "catalogue-aaaaaaaaaaaaaaaaaaaaaaaa",
      identity_revision: "4",
      activation_version: "1",
      activated_at: fetchedAt,
    };

    await assert.rejects(store.activateGeneration({
      generationId: built.generationId,
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    }), error => error instanceof CatalogueActiveGenerationConflictError);
    assert.equal(pool.client.active.generation_id, "catalogue-aaaaaaaaaaaaaaaaaaaaaaaa");
  });

  it("rejects a generation built against an older identity revision", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const old = snapshot({ identityRevision: 3 });
    await store.persistGeneration(old);

    await assert.rejects(store.activateGeneration({
      generationId: old.generationId,
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    }), error => error instanceof CatalogueGenerationRevisionMismatchError);
    assert.equal(pool.client.active.generation_id, null);
  });

  it("rolls back to a prior immutable generation with the same identity revision", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const prior = snapshot({ title: "Prior generation" });
    const current = snapshot({ title: "Current generation" });
    await store.persistGeneration(prior);
    await store.persistGeneration(current);
    await store.activateGeneration({
      generationId: current.generationId,
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    });
    const rolledBack = await store.rollbackGeneration({
      generationId: prior.generationId,
      expectedActiveGenerationId: current.generationId,
      expectedIdentityRevision: 4,
    });

    assert.equal(rolledBack.generationId, prior.generationId);
    assert.equal(rolledBack.activationVersion, 2);
  });

  it("fails closed when the requested generation does not exist", async () => {
    const pool = new FakePool();
    const store = repository(pool);

    await assert.rejects(store.activateGeneration({
      generationId: "catalogue-aaaaaaaaaaaaaaaaaaaaaaaa",
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    }), error => error instanceof CatalogueGenerationNotFoundError);
    assert.equal(pool.client.active.generation_id, null);
  });

  it("reads the active pointer and immutable generation in one repeatable-read transaction", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();
    await store.persistGeneration(built);
    await store.activateGeneration({
      generationId: built.generationId,
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    });
    pool.client.queries.length = 0;

    const result = await store.readActiveGenerationSnapshot();
    assert.equal(result.status, "ready");
    if (result.status !== "ready") throw new Error("Expected a ready catalogue snapshot");
    assert.equal(result.snapshot.generationId, built.generationId);
    assert.equal(result.snapshot.contentSha256, built.contentSha256);
    assert.equal(result.active.isCurrent, true);
    assert.ok(pool.client.queries[0]?.startsWith("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"));
    const identityRead = pool.client.queries.findIndex(query =>
      query.includes("FROM ANIME_IDENTITY_REPOSITORY_STATE"),
    );
    const pointerRead = pool.client.queries.findIndex(query =>
      query.includes("FROM RECOMMENDATION_CATALOGUE_ACTIVE_GENERATION"),
    );
    const generationRead = pool.client.queries.findIndex(query =>
      query.includes("FROM RECOMMENDATION_CATALOGUE_GENERATIONS"),
    );
    assert.ok(identityRead > 0 && pointerRead > identityRead && generationRead > pointerRead);
    assert.equal(pool.client.queries.at(-1), "COMMIT");
  });

  it("returns an explicit empty state when no production generation is active", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const result = await store.readActiveGenerationSnapshot();
    assert.equal(result.status, "empty");
    assert.equal(result.snapshot, null);
    assert.equal(result.active.generationId, null);
    assert.equal(pool.client.queries.at(-1), "COMMIT");
  });

  it("does not expose a generation when the active pointer is stale", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    const built = snapshot();
    await store.persistGeneration(built);
    await store.activateGeneration({
      generationId: built.generationId,
      expectedActiveGenerationId: null,
      expectedIdentityRevision: 4,
    });
    pool.client.identityRevision = 5;
    pool.client.queries.length = 0;

    const result = await store.readActiveGenerationSnapshot();
    assert.equal(result.status, "stale");
    assert.equal(result.snapshot, null);
    assert.equal(result.active.isCurrent, false);
    assert.equal(pool.client.queries.some(query =>
      query.includes("FROM RECOMMENDATION_CATALOGUE_GENERATIONS"),
    ), false);
    assert.equal(pool.client.queries.at(-1), "COMMIT");
  });

  it("fails closed when an active pointer references a missing generation payload", async () => {
    const pool = new FakePool();
    const store = repository(pool);
    pool.client.active = {
      generation_id: "catalogue-aaaaaaaaaaaaaaaaaaaaaaaa",
      identity_revision: "4",
      activation_version: "1",
      activated_at: fetchedAt,
    };

    await assert.rejects(
      store.readActiveGenerationSnapshot(),
      error => error instanceof CatalogueGenerationNotFoundError,
    );
    assert.equal(pool.client.queries.at(-1), "ROLLBACK");
  });

});
