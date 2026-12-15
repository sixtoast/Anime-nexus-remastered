-- Persistent immutable production recommendation catalogue generations.
-- Apply only through the project's approved Neon migration process.

CREATE TABLE recommendation_catalogue_generations (
  generation_id text PRIMARY KEY
    CHECK (generation_id ~ '^catalogue-[a-f0-9]{24}$'),
  schema_version smallint NOT NULL CHECK (schema_version = 1),
  identity_revision bigint NOT NULL CHECK (identity_revision >= 0),
  profile_count integer NOT NULL CHECK (profile_count > 0),
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL,
  stored_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recommendation_catalogue_generation_payload_matches CHECK (
    payload->>'generationId' = generation_id
    AND (payload->>'schemaVersion')::integer = schema_version
    AND (payload->>'identityRevision')::bigint = identity_revision
    AND (payload->>'profileCount')::integer = profile_count
    AND payload->>'contentSha256' = content_sha256
  )
);

CREATE INDEX recommendation_catalogue_generations_revision_idx
  ON recommendation_catalogue_generations (identity_revision, stored_at DESC);

CREATE TABLE recommendation_catalogue_active_generation (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  generation_id text REFERENCES recommendation_catalogue_generations(generation_id) ON DELETE RESTRICT,
  identity_revision bigint CHECK (identity_revision IS NULL OR identity_revision >= 0),
  activation_version bigint NOT NULL DEFAULT 0 CHECK (activation_version >= 0),
  activated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recommendation_catalogue_active_generation_state CHECK (
    (generation_id IS NULL AND identity_revision IS NULL AND activated_at IS NULL)
    OR
    (generation_id IS NOT NULL AND identity_revision IS NOT NULL AND activated_at IS NOT NULL)
  )
);

INSERT INTO recommendation_catalogue_active_generation (singleton)
VALUES (true)
ON CONFLICT (singleton) DO NOTHING;

-- Deliberately no UPDATE/DELETE API is provided for generation payloads.
-- Active pointer changes are serialised against identity-revision writes by
-- locking anime_identity_repository_state before locking this singleton row.

CREATE FUNCTION reject_recommendation_catalogue_generation_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Recommendation catalogue generations are immutable';
END;
$$;

CREATE TRIGGER recommendation_catalogue_generations_immutable
BEFORE UPDATE OR DELETE ON recommendation_catalogue_generations
FOR EACH ROW
EXECUTE FUNCTION reject_recommendation_catalogue_generation_mutation();
