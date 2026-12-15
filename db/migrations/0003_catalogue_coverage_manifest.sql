-- Upgrade immutable production catalogue snapshots to schema v2.
-- Schema v2 binds bounded discovery coverage metadata into the content hash.

ALTER TABLE recommendation_catalogue_generations
  DROP CONSTRAINT recommendation_catalogue_generations_schema_version_check;

ALTER TABLE recommendation_catalogue_generations
  ADD CONSTRAINT recommendation_catalogue_generations_schema_version_check
  CHECK (schema_version = 2);
