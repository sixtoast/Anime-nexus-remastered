-- Upgrade immutable production catalogue snapshots to schema v3.
-- Schema v3 commits source-attributed hard-eligibility metadata into the
-- same content-addressed JSONB payload and generation hash as ItemProfiles.
-- Apply only through the project's approved Neon migration process.

ALTER TABLE recommendation_catalogue_generations
  DROP CONSTRAINT recommendation_catalogue_generations_schema_version_check;

ALTER TABLE recommendation_catalogue_generations
  ADD CONSTRAINT recommendation_catalogue_generations_schema_version_check
  CHECK (schema_version = 3);

ALTER TABLE recommendation_catalogue_generations
  ADD CONSTRAINT recommendation_catalogue_generation_eligibility_metadata_matches
  CHECK (
    CASE
      WHEN payload ? 'eligibilityMetadata'
       AND jsonb_typeof(payload->'eligibilityMetadata') = 'array'
      THEN jsonb_array_length(payload->'eligibilityMetadata') = profile_count
      ELSE false
    END
  );
