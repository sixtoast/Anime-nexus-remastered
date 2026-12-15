import { Pool, type PoolClient, type QueryResultRow } from "pg";
import {
  createIdentityMappingEvidence,
  createProviderIdentifier,
  createResolvedAnimeIdentity,
  parseCanonicalAnimeId,
  providerIdentifierKey,
  type AnimeIdentityProvider,
  type CanonicalAnimeId,
  type IdentityAssignment,
  type IdentityMappingEvidence,
  type ProviderIdentifier,
  type ResolvedAnimeIdentity,
} from "./domain/anime-identity.ts";
import {
  AnimeIdentityAssignmentConflictError,
  AnimeIdentityRevisionConflictError,
  validateIdentityAssignments,
  type AnimeIdentityRepository,
  type AnimeIdentityRepositorySnapshot,
  type ResolvedAnimeIdentityBatch,
} from "./anime-identity-repository.ts";

interface RevisionRow extends QueryResultRow {
  revision: string;
}

interface AssignmentRow extends QueryResultRow {
  provider: string;
  provider_id: string;
  canonical_id: string;
}

interface EntityRow extends QueryResultRow {
  canonical_id: string;
  mapping_status: "provider-only" | "cross-provider-verified";
  evidence: unknown;
}

const PROVIDERS = new Set<AnimeIdentityProvider>([
  "anilist", "mal", "kitsu", "shikimori", "tmdb", "tvdb", "imdb",
  "anidb", "simkl", "watchmode", "animethemes", "wikidata", "mangadex", "fanart",
]);

function assertUniqueIdentifiers(identifiers: readonly ProviderIdentifier[]): void {
  const keys = identifiers.map(providerIdentifierKey);
  if (new Set(keys).size !== keys.length) {
    throw new TypeError("Identity repository requests cannot contain duplicate provider identifiers");
  }
}

function toSafeRevision(value: string): number {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new RangeError("Database identity revision is outside the safe integer range");
  }
  return revision;
}

function hydrateProviderIdentifier(row: Pick<AssignmentRow, "provider" | "provider_id">): ProviderIdentifier {
  if (!PROVIDERS.has(row.provider as AnimeIdentityProvider)) {
    throw new TypeError(`Database returned an unsupported identity provider: ${row.provider}`);
  }
  return createProviderIdentifier(row.provider as AnimeIdentityProvider, row.provider_id);
}

function hydrateEvidence(value: unknown): IdentityMappingEvidence[] {
  const parsed: unknown = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(parsed)) throw new TypeError("Stored identity evidence must be a JSON array");

  return parsed.map((entry: unknown) => {
    if (!entry || typeof entry !== "object") {
      throw new TypeError("Stored identity evidence entry is invalid");
    }
    const item = entry as Record<string, unknown>;
    if (
      typeof item.source !== "object" || item.source === null ||
      typeof item.target !== "object" || item.target === null ||
      typeof item.method !== "string" ||
      typeof item.confidence !== "number" ||
      typeof item.observedAt !== "string"
    ) {
      throw new TypeError("Stored identity evidence entry is incomplete");
    }
    const source = item.source as Record<string, unknown>;
    const target = item.target as Record<string, unknown>;
    if (
      typeof source.provider !== "string" || typeof source.id !== "string" ||
      typeof target.provider !== "string" || typeof target.id !== "string"
    ) {
      throw new TypeError("Stored identity evidence identifiers are invalid");
    }
    const evidence = createIdentityMappingEvidence({
      source: createProviderIdentifier(source.provider as AnimeIdentityProvider, source.id),
      target: createProviderIdentifier(target.provider as AnimeIdentityProvider, target.id),
      method: item.method as IdentityMappingEvidence["method"],
      confidence: item.confidence,
      observedAt: item.observedAt,
      ...(typeof item.evidenceRef === "string" ? { evidenceRef: item.evidenceRef } : {}),
    });
    return evidence;
  });
}

async function readRevision(client: PoolClient): Promise<number> {
  const result = await client.query<RevisionRow>(
    "SELECT revision::text AS revision FROM anime_identity_repository_state WHERE singleton = true",
  );
  if (!result.rows[0]) throw new Error("Anime identity repository state row is missing");
  return toSafeRevision(result.rows[0].revision);
}

async function readResolvedByCanonicalId(
  client: PoolClient,
  canonicalId: CanonicalAnimeId,
): Promise<ResolvedAnimeIdentity | null> {
  const entityResult = await client.query<EntityRow>(
    `SELECT canonical_id, mapping_status, evidence
       FROM anime_identity_entities
      WHERE canonical_id = $1`,
    [canonicalId],
  );
  const entity = entityResult.rows[0];
  if (!entity) return null;

  const identifierResult = await client.query<AssignmentRow>(
    `SELECT provider, provider_id, canonical_id
       FROM anime_identity_provider_identifiers
      WHERE canonical_id = $1
      ORDER BY provider, provider_id`,
    [canonicalId],
  );
  const canonical = parseCanonicalAnimeId(entity.canonical_id);
  if (!canonical) throw new TypeError("Database returned an invalid Nexus canonical anime ID");

  return createResolvedAnimeIdentity({
    canonicalId: canonical,
    identifiers: identifierResult.rows.map(hydrateProviderIdentifier),
    mappingStatus: entity.mapping_status,
    evidence: hydrateEvidence(entity.evidence),
  });
}

export interface PostgresAnimeIdentityRepositoryOptions {
  readonly connectionString?: string;
  /** Injection point for tests; production callers should omit this. */
  readonly pool?: Pool;
}

/**
 * PostgreSQL-backed identity repository.
 *
 * All writes lock the singleton revision row before checking aliases. This
 * serialises repository commits, making the revision check and alias assignment
 * atomic even when multiple application instances write concurrently.
 */
export class PostgresAnimeIdentityRepository implements AnimeIdentityRepository {
  private readonly pool: Pool;

  constructor(options: PostgresAnimeIdentityRepositoryOptions = {}) {
    if (options.pool) {
      this.pool = options.pool;
      return;
    }
    const connectionString = options.connectionString ?? process.env.ANIME_NEXUS_DATABASE_URL;
    if (!connectionString) {
      throw new Error("ANIME_NEXUS_DATABASE_URL is required for the PostgreSQL identity repository");
    }
    this.pool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      application_name: "anime-nexus-identity",
      ssl: { rejectUnauthorized: true },
    });
  }

  async readAssignments(
    identifiers: readonly ProviderIdentifier[],
  ): Promise<AnimeIdentityRepositorySnapshot & { readonly assignments: readonly IdentityAssignment[] }> {
    assertUniqueIdentifiers(identifiers);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const revision = await readRevision(client);
      const providers = identifiers.map(identifier => identifier.provider);
      const providerIds = identifiers.map(identifier => identifier.id);
      const result = await client.query<AssignmentRow>(
        `SELECT provider, provider_id, canonical_id
           FROM anime_identity_provider_identifiers
          WHERE (provider, provider_id) IN (
            SELECT requested.provider, requested.provider_id
              FROM unnest($1::text[], $2::text[]) AS requested(provider, provider_id)
          )
          ORDER BY provider, provider_id`,
        [providers, providerIds],
      );
      const assignments = result.rows.map(row => ({
        identifier: hydrateProviderIdentifier(row),
        canonicalId: parseCanonicalAnimeId(row.canonical_id),
      }));
      if (assignments.some(item => item.canonicalId === null)) {
        throw new TypeError("Database returned an invalid Nexus canonical anime ID");
      }
      const validAssignments = assignments as IdentityAssignment[];
      validateIdentityAssignments(identifiers, validAssignments);
      await client.query("COMMIT");
      return { revision, assignments: validAssignments };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async readResolvedIdentities(
    identifiers: readonly ProviderIdentifier[],
  ): Promise<ResolvedAnimeIdentityBatch> {
    assertUniqueIdentifiers(identifiers);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const revision = await readRevision(client);
      const providers = identifiers.map(identifier => identifier.provider);
      const providerIds = identifiers.map(identifier => identifier.id);
      const assignmentResult = await client.query<AssignmentRow>(
        `SELECT provider, provider_id, canonical_id
           FROM anime_identity_provider_identifiers
          WHERE (provider, provider_id) IN (
            SELECT requested.provider, requested.provider_id
              FROM unnest($1::text[], $2::text[]) AS requested(provider, provider_id)
          )
          ORDER BY provider, provider_id`,
        [providers, providerIds],
      );
      const assignments = assignmentResult.rows.map(row => ({
        identifier: hydrateProviderIdentifier(row),
        canonicalId: parseCanonicalAnimeId(row.canonical_id),
      }));
      if (assignments.some(item => item.canonicalId === null)) {
        throw new TypeError("Database returned an invalid Nexus canonical anime ID");
      }
      const validAssignments = assignments as IdentityAssignment[];
      validateIdentityAssignments(identifiers, validAssignments);
      const canonicalIds = [...new Set(validAssignments.map(item => item.canonicalId))];

      if (canonicalIds.length === 0) {
        await client.query("COMMIT");
        return { revision, assignments: validAssignments, identities: [] };
      }

      const entityResult = await client.query<EntityRow>(
        `SELECT canonical_id, mapping_status, evidence
           FROM anime_identity_entities
          WHERE canonical_id = ANY($1::text[])
          ORDER BY canonical_id`,
        [canonicalIds],
      );
      const aliasResult = await client.query<AssignmentRow>(
        `SELECT provider, provider_id, canonical_id
           FROM anime_identity_provider_identifiers
          WHERE canonical_id = ANY($1::text[])
          ORDER BY canonical_id, provider, provider_id`,
        [canonicalIds],
      );

      const aliasesByCanonicalId = new Map<string, ProviderIdentifier[]>();
      for (const row of aliasResult.rows) {
        const canonicalId = parseCanonicalAnimeId(row.canonical_id);
        if (!canonicalId || !canonicalIds.includes(canonicalId)) {
          throw new TypeError("Database returned an unexpected canonical identity alias");
        }
        const aliases = aliasesByCanonicalId.get(canonicalId) ?? [];
        aliases.push(hydrateProviderIdentifier(row));
        aliasesByCanonicalId.set(canonicalId, aliases);
      }

      const identities = entityResult.rows.map(entity => {
        const canonicalId = parseCanonicalAnimeId(entity.canonical_id);
        if (!canonicalId || !canonicalIds.includes(canonicalId)) {
          throw new TypeError("Database returned an unexpected canonical identity entity");
        }
        const aliases = aliasesByCanonicalId.get(canonicalId) ?? [];
        if (aliases.length === 0) {
          throw new TypeError("Resolved canonical identity has no provider identifiers");
        }
        return createResolvedAnimeIdentity({
          canonicalId,
          identifiers: aliases,
          mappingStatus: entity.mapping_status,
          evidence: hydrateEvidence(entity.evidence),
        });
      });

      const identityByCanonicalId = new Map(
        identities.map(identity => [identity.canonicalId, identity]),
      );
      if (identityByCanonicalId.size !== canonicalIds.length) {
        throw new TypeError("One or more provider assignments reference a missing canonical identity");
      }
      for (const assignment of validAssignments) {
        const identity = identityByCanonicalId.get(assignment.canonicalId);
        if (!identity || !identity.identifiers.some(identifier =>
          providerIdentifierKey(identifier) === providerIdentifierKey(assignment.identifier),
        )) {
          throw new TypeError("Canonical identity hydration does not contain a requested provider assignment");
        }
      }

      await client.query("COMMIT");
      return { revision, assignments: validAssignments, identities };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async readByCanonicalId(canonicalId: CanonicalAnimeId): Promise<ResolvedAnimeIdentity | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const identity = await readResolvedByCanonicalId(client, canonicalId);
      await client.query("COMMIT");
      return identity;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async readByIdentifier(identifier: ProviderIdentifier): Promise<ResolvedAnimeIdentity | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const result = await client.query<AssignmentRow>(
        `SELECT provider, provider_id, canonical_id
           FROM anime_identity_provider_identifiers
          WHERE provider = $1 AND provider_id = $2`,
        [identifier.provider, identifier.id],
      );
      const row = result.rows[0];
      const canonicalId = row ? parseCanonicalAnimeId(row.canonical_id) : null;
      if (row && !canonicalId) throw new TypeError("Database returned an invalid Nexus canonical anime ID");
      const identity = canonicalId ? await readResolvedByCanonicalId(client, canonicalId) : null;
      await client.query("COMMIT");
      return identity;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async commitResolved(
    identity: ResolvedAnimeIdentity,
    expectedRevision: number,
  ): Promise<AnimeIdentityRepositorySnapshot> {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      throw new RangeError("expectedRevision must be a non-negative safe integer");
    }
    const validatedIdentity = createResolvedAnimeIdentity(identity);
    assertUniqueIdentifiers(validatedIdentity.identifiers);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const state = await client.query<RevisionRow>(
        `SELECT revision::text AS revision
           FROM anime_identity_repository_state
          WHERE singleton = true
          FOR UPDATE`,
      );
      if (!state.rows[0]) throw new Error("Anime identity repository state row is missing");
      const actualRevision = toSafeRevision(state.rows[0].revision);
      if (actualRevision !== expectedRevision) {
        throw new AnimeIdentityRevisionConflictError(expectedRevision, actualRevision);
      }

      const providers = validatedIdentity.identifiers.map(identifier => identifier.provider);
      const providerIds = validatedIdentity.identifiers.map(identifier => identifier.id);
      const existing = await client.query<AssignmentRow>(
        `SELECT provider, provider_id, canonical_id
           FROM anime_identity_provider_identifiers
          WHERE (provider, provider_id) IN (
            SELECT requested.provider, requested.provider_id
              FROM unnest($1::text[], $2::text[]) AS requested(provider, provider_id)
          )
          FOR UPDATE`,
        [providers, providerIds],
      );
      for (const row of existing.rows) {
        if (row.canonical_id !== validatedIdentity.canonicalId) {
          const identifier = hydrateProviderIdentifier(row);
          const existingCanonicalId = parseCanonicalAnimeId(row.canonical_id);
          if (!existingCanonicalId) throw new TypeError("Database returned an invalid Nexus canonical anime ID");
          throw new AnimeIdentityAssignmentConflictError(
            identifier,
            existingCanonicalId,
            validatedIdentity.canonicalId,
          );
        }
      }

      await client.query(
        `INSERT INTO anime_identity_entities (canonical_id, mapping_status, evidence)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (canonical_id) DO UPDATE SET
           mapping_status = CASE
             WHEN anime_identity_entities.mapping_status = 'cross-provider-verified'
               OR EXCLUDED.mapping_status = 'cross-provider-verified'
             THEN 'cross-provider-verified'
             ELSE 'provider-only'
           END,
           evidence = (
             SELECT COALESCE(jsonb_agg(DISTINCT evidence_item), '[]'::jsonb)
               FROM jsonb_array_elements(anime_identity_entities.evidence || EXCLUDED.evidence) AS expanded(evidence_item)
           ),
           updated_at = now()`,
        [
          validatedIdentity.canonicalId,
          validatedIdentity.mappingStatus,
          JSON.stringify(validatedIdentity.evidence),
        ],
      );

      for (const identifier of validatedIdentity.identifiers) {
        await client.query(
          `INSERT INTO anime_identity_provider_identifiers (provider, provider_id, canonical_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (provider, provider_id) DO NOTHING`,
          [identifier.provider, identifier.id, validatedIdentity.canonicalId],
        );
      }

      const updated = await client.query<RevisionRow>(
        `UPDATE anime_identity_repository_state
            SET revision = revision + 1, updated_at = now()
          WHERE singleton = true
          RETURNING revision::text AS revision`,
      );
      if (!updated.rows[0]) throw new Error("Anime identity repository revision could not be advanced");
      const revision = toSafeRevision(updated.rows[0].revision);
      await client.query("COMMIT");
      return { revision };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
