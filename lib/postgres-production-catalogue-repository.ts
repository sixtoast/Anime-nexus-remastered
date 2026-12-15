import { Pool, type PoolClient, type QueryResultRow } from "pg";
import {
  validateProductionCatalogueSnapshot,
  type ProductionCatalogueSnapshot,
} from "./production-catalogue-snapshot.ts";

interface GenerationRow extends QueryResultRow {
  generation_id: string;
  identity_revision: string;
  profile_count: number;
  content_sha256: string;
  payload: unknown;
  created_at: string;
}

interface ActiveGenerationRow extends QueryResultRow {
  generation_id: string | null;
  identity_revision: string | null;
  activation_version: string;
  activated_at: string | null;
}

export interface ActiveProductionCatalogueGeneration {
  readonly generationId: string | null;
  readonly identityRevision: number | null;
  readonly activationVersion: number;
  readonly activatedAt: string | null;
  readonly currentIdentityRevision: number;
  /** False when no generation is active or the active generation is stale. */
  readonly isCurrent: boolean;
}

export type ActiveProductionCatalogueSnapshotRead =
  | {
      readonly status: "empty";
      readonly active: ActiveProductionCatalogueGeneration;
      readonly snapshot: null;
    }
  | {
      readonly status: "stale";
      readonly active: ActiveProductionCatalogueGeneration;
      readonly snapshot: null;
    }
  | {
      readonly status: "ready";
      readonly active: ActiveProductionCatalogueGeneration;
      readonly snapshot: ProductionCatalogueSnapshot;
    };

export interface PostgresProductionCatalogueRepositoryOptions {
  readonly connectionString?: string;
  /** Injection point for tests; production callers should omit this. */
  readonly pool?: Pool;
}

export interface ActivateProductionCatalogueInput {
  readonly generationId: string;
  /** The active generation observed by the caller; null means no generation is active. */
  readonly expectedActiveGenerationId: string | null;
  /** The identity revision observed by the caller and expected to remain current. */
  readonly expectedIdentityRevision: number;
}

export class CatalogueGenerationNotFoundError extends Error {
  constructor(generationId: string) {
    super(`Production catalogue generation not found: ${generationId}`);
    this.name = "CatalogueGenerationNotFoundError";
  }
}

export class CatalogueActiveGenerationConflictError extends Error {
  readonly expectedGenerationId: string | null;
  readonly actualGenerationId: string | null;

  constructor(expectedGenerationId: string | null, actualGenerationId: string | null) {
    super("Active production catalogue changed before activation; retry from a fresh snapshot");
    this.name = "CatalogueActiveGenerationConflictError";
    this.expectedGenerationId = expectedGenerationId;
    this.actualGenerationId = actualGenerationId;
  }
}

export class CatalogueIdentityRevisionConflictError extends Error {
  readonly expectedRevision: number;
  readonly actualRevision: number;

  constructor(expectedRevision: number, actualRevision: number) {
    super(`Catalogue activation identity revision conflict: expected ${expectedRevision}, found ${actualRevision}`);
    this.name = "CatalogueIdentityRevisionConflictError";
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

export class CatalogueGenerationRevisionMismatchError extends Error {
  readonly generationRevision: number;
  readonly currentRevision: number;

  constructor(generationRevision: number, currentRevision: number) {
    super(`Catalogue generation revision ${generationRevision} does not match current identity revision ${currentRevision}`);
    this.name = "CatalogueGenerationRevisionMismatchError";
    this.generationRevision = generationRevision;
    this.currentRevision = currentRevision;
  }
}

function safeRevision(value: string, label: string): number {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new RangeError(`${label} is outside the safe integer range`);
  }
  return revision;
}

function assertGenerationId(value: string): void {
  if (!/^catalogue-[a-f0-9]{24}$/.test(value)) {
    throw new TypeError("Invalid production catalogue generation ID");
  }
}

function parseSnapshot(value: unknown): ProductionCatalogueSnapshot {
  const parsed: unknown = typeof value === "string" ? JSON.parse(value) : value;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new TypeError("Stored production catalogue payload must be a JSON object");
  }
  return validateProductionCatalogueSnapshot(parsed as ProductionCatalogueSnapshot);
}

function hydrateGeneration(row: GenerationRow): ProductionCatalogueSnapshot {
  const snapshot = parseSnapshot(row.payload);
  if (
    snapshot.generationId !== row.generation_id ||
    snapshot.identityRevision !== safeRevision(row.identity_revision, "Stored identity revision") ||
    snapshot.profileCount !== row.profile_count ||
    snapshot.contentSha256 !== row.content_sha256
  ) {
    throw new TypeError("Stored production catalogue metadata does not match its validated payload");
  }
  return snapshot;
}

function hydrateActive(
  row: ActiveGenerationRow,
  currentIdentityRevision: number,
): ActiveProductionCatalogueGeneration {
  const identityRevision = row.identity_revision === null
    ? null
    : safeRevision(row.identity_revision, "Active catalogue identity revision");
  const activationVersion = safeRevision(row.activation_version, "Catalogue activation version");
  if ((row.generation_id === null) !== (identityRevision === null) ||
      (row.generation_id === null) !== (row.activated_at === null)) {
    throw new TypeError("Stored active catalogue pointer is internally inconsistent");
  }
  if (row.generation_id !== null) assertGenerationId(row.generation_id);
  return {
    generationId: row.generation_id,
    identityRevision,
    activationVersion,
    activatedAt: row.activated_at,
    currentIdentityRevision,
    isCurrent: row.generation_id !== null && identityRevision === currentIdentityRevision,
  };
}

/**
 * PostgreSQL persistence for immutable production catalogue generations.
 *
 * Activation locks the identity revision row FOR SHARE before locking the
 * active pointer FOR UPDATE. Identity commits take FOR UPDATE on that same
 * revision row, so the pointer cannot be activated against a revision that
 * changes midway through the transaction.
 */
export class PostgresProductionCatalogueRepository {
  private readonly pool: Pool;

  constructor(options: PostgresProductionCatalogueRepositoryOptions = {}) {
    if (options.pool) {
      this.pool = options.pool;
      return;
    }
    const connectionString = options.connectionString ?? process.env.ANIME_NEXUS_DATABASE_URL;
    if (!connectionString) {
      throw new Error("ANIME_NEXUS_DATABASE_URL is required for production catalogue persistence");
    }
    this.pool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      application_name: "anime-nexus-catalogue",
      ssl: { rejectUnauthorized: true },
    });
  }

  /** Insert once; repeated writes of the same content-addressed generation are idempotent. */
  async persistGeneration(
    input: ProductionCatalogueSnapshot,
  ): Promise<ProductionCatalogueSnapshot> {
    const snapshot = validateProductionCatalogueSnapshot(input);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO recommendation_catalogue_generations
           (generation_id, schema_version, identity_revision, profile_count,
            content_sha256, payload, created_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::timestamptz)
         ON CONFLICT (generation_id) DO NOTHING`,
        [
          snapshot.generationId,
          snapshot.schemaVersion,
          snapshot.identityRevision,
          snapshot.profileCount,
          snapshot.contentSha256,
          JSON.stringify(snapshot),
          snapshot.createdAt,
        ],
      );
      const stored = await client.query<GenerationRow>(
        `SELECT generation_id, identity_revision::text AS identity_revision,
                profile_count, content_sha256, payload, created_at::text AS created_at
           FROM recommendation_catalogue_generations
          WHERE generation_id = $1
          FOR KEY SHARE`,
        [snapshot.generationId],
      );
      if (!stored.rows[0]) throw new Error("Production catalogue generation was not persisted");
      const existing = hydrateGeneration(stored.rows[0]);
      if (existing.contentSha256 !== snapshot.contentSha256) {
        throw new TypeError("Content-addressed generation ID is already occupied by different content");
      }
      await client.query("COMMIT");
      return existing;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Read and revalidate a persisted generation before it can be indexed. */
  async readGeneration(generationId: string): Promise<ProductionCatalogueSnapshot | null> {
    assertGenerationId(generationId);
    const result = await this.pool.query<GenerationRow>(
      `SELECT generation_id, identity_revision::text AS identity_revision,
              profile_count, content_sha256, payload, created_at::text AS created_at
         FROM recommendation_catalogue_generations
        WHERE generation_id = $1`,
      [generationId],
    );
    return result.rows[0] ? hydrateGeneration(result.rows[0]) : null;
  }

  /**
   * Read the identity revision, active pointer and immutable generation payload
   * in one repeatable-read transaction. A stale pointer never exposes payload.
   */
  async readActiveGenerationSnapshot(): Promise<ActiveProductionCatalogueSnapshotRead> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const identityState = await client.query<{ revision: string } & QueryResultRow>(
        `SELECT revision::text AS revision
           FROM anime_identity_repository_state
          WHERE singleton = true`,
      );
      if (!identityState.rows[0]) throw new Error("Anime identity repository state row is missing");
      const currentIdentityRevision = safeRevision(
        identityState.rows[0].revision,
        "Current identity revision",
      );
      const activeResult = await client.query<ActiveGenerationRow>(
        `SELECT generation_id, identity_revision::text AS identity_revision,
                activation_version::text AS activation_version,
                activated_at::text AS activated_at
           FROM recommendation_catalogue_active_generation
          WHERE singleton = true`,
      );
      if (!activeResult.rows[0]) throw new Error("Active production catalogue pointer row is missing");
      const active = hydrateActive(activeResult.rows[0], currentIdentityRevision);

      if (active.generationId === null) {
        await client.query("COMMIT");
        return { status: "empty", active, snapshot: null };
      }
      if (!active.isCurrent || active.identityRevision === null) {
        await client.query("COMMIT");
        return { status: "stale", active, snapshot: null };
      }

      // Generation rows are immutable; no row lock is needed in this read-only transaction.
      const generationResult = await client.query<GenerationRow>(
        `SELECT generation_id, identity_revision::text AS identity_revision,
                profile_count, content_sha256, payload, created_at::text AS created_at
           FROM recommendation_catalogue_generations
          WHERE generation_id = $1`,
        [active.generationId],
      );
      if (!generationResult.rows[0]) {
        throw new CatalogueGenerationNotFoundError(active.generationId);
      }
      const snapshot = hydrateGeneration(generationResult.rows[0]);
      if (snapshot.identityRevision !== active.identityRevision) {
        throw new CatalogueGenerationRevisionMismatchError(
          snapshot.identityRevision,
          active.identityRevision,
        );
      }
      await client.query("COMMIT");
      return { status: "ready", active, snapshot };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async readActiveGeneration(): Promise<ActiveProductionCatalogueGeneration> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const identityState = await client.query<{ revision: string } & QueryResultRow>(
        `SELECT revision::text AS revision
           FROM anime_identity_repository_state
          WHERE singleton = true`,
      );
      if (!identityState.rows[0]) throw new Error("Anime identity repository state row is missing");
      const currentIdentityRevision = safeRevision(
        identityState.rows[0].revision,
        "Current identity revision",
      );
      const result = await client.query<ActiveGenerationRow>(
        `SELECT generation_id, identity_revision::text AS identity_revision,
                activation_version::text AS activation_version,
                activated_at::text AS activated_at
           FROM recommendation_catalogue_active_generation
          WHERE singleton = true`,
      );
      if (!result.rows[0]) throw new Error("Active production catalogue pointer row is missing");
      const active = hydrateActive(result.rows[0], currentIdentityRevision);
      await client.query("COMMIT");
      return active;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Compare-and-swap the active generation. The target generation must have
   * been built against the current identity revision. The same operation can
   * restore a prior generation, provided it still matches that revision.
   */
  async activateGeneration(
    input: ActivateProductionCatalogueInput,
  ): Promise<ActiveProductionCatalogueGeneration> {
    assertGenerationId(input.generationId);
    if (!Number.isSafeInteger(input.expectedIdentityRevision) || input.expectedIdentityRevision < 0) {
      throw new RangeError("expectedIdentityRevision must be a non-negative safe integer");
    }
    if (input.expectedActiveGenerationId !== null) {
      assertGenerationId(input.expectedActiveGenerationId);
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const identityState = await client.query<{ revision: string } & QueryResultRow>(
        `SELECT revision::text AS revision
           FROM anime_identity_repository_state
          WHERE singleton = true
          FOR SHARE`,
      );
      if (!identityState.rows[0]) throw new Error("Anime identity repository state row is missing");
      const currentRevision = safeRevision(identityState.rows[0].revision, "Current identity revision");
      if (currentRevision !== input.expectedIdentityRevision) {
        throw new CatalogueIdentityRevisionConflictError(input.expectedIdentityRevision, currentRevision);
      }

      const activeResult = await client.query<ActiveGenerationRow>(
        `SELECT generation_id, identity_revision::text AS identity_revision,
                activation_version::text AS activation_version,
                activated_at::text AS activated_at
           FROM recommendation_catalogue_active_generation
          WHERE singleton = true
          FOR UPDATE`,
      );
      if (!activeResult.rows[0]) throw new Error("Active production catalogue pointer row is missing");
      const active = hydrateActive(activeResult.rows[0], currentRevision);
      if (active.generationId !== input.expectedActiveGenerationId) {
        throw new CatalogueActiveGenerationConflictError(
          input.expectedActiveGenerationId,
          active.generationId,
        );
      }

      const generationResult = await client.query<GenerationRow>(
        `SELECT generation_id, identity_revision::text AS identity_revision,
                profile_count, content_sha256, payload, created_at::text AS created_at
           FROM recommendation_catalogue_generations
          WHERE generation_id = $1
          FOR KEY SHARE`,
        [input.generationId],
      );
      if (!generationResult.rows[0]) throw new CatalogueGenerationNotFoundError(input.generationId);
      const targetSnapshot = hydrateGeneration(generationResult.rows[0]);
      const generationRevision = targetSnapshot.identityRevision;
      if (generationRevision !== currentRevision) {
        throw new CatalogueGenerationRevisionMismatchError(generationRevision, currentRevision);
      }

      const updated = await client.query<ActiveGenerationRow>(
        `UPDATE recommendation_catalogue_active_generation
            SET generation_id = $1,
                identity_revision = $2,
                activation_version = activation_version + 1,
                activated_at = now(),
                updated_at = now()
          WHERE singleton = true
            AND generation_id IS NOT DISTINCT FROM $3
          RETURNING generation_id, identity_revision::text AS identity_revision,
                    activation_version::text AS activation_version,
                    activated_at::text AS activated_at`,
        [input.generationId, currentRevision, input.expectedActiveGenerationId],
      );
      if (!updated.rows[0]) {
        throw new CatalogueActiveGenerationConflictError(
          input.expectedActiveGenerationId,
          active.generationId,
        );
      }
      const result = hydrateActive(updated.rows[0], currentRevision);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Explicit rollback wrapper; it retains all CAS and identity-revision safeguards. */
  async rollbackGeneration(input: ActivateProductionCatalogueInput): Promise<ActiveProductionCatalogueGeneration> {
    return this.activateGeneration(input);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
