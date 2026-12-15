-- Applied to Neon project anime-nexus-core / database anime_nexus.
-- Keep this file in sync with the production schema; do not apply by hand.

CREATE TABLE anime_identity_repository_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO anime_identity_repository_state (singleton, revision)
VALUES (true, 0);

CREATE TABLE anime_identity_entities (
  canonical_id text PRIMARY KEY CHECK (canonical_id LIKE 'anime:%'),
  mapping_status text NOT NULL CHECK (mapping_status IN ('provider-only', 'cross-provider-verified')),
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(evidence) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE anime_identity_provider_identifiers (
  provider text NOT NULL CHECK (provider IN ('anilist','mal','kitsu','shikimori','tmdb','tvdb','imdb','anidb','simkl','watchmode','animethemes','wikidata','mangadex','fanart')),
  provider_id text NOT NULL CHECK (length(provider_id) > 0),
  canonical_id text NOT NULL REFERENCES anime_identity_entities(canonical_id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_id)
);

CREATE INDEX anime_identity_provider_identifiers_canonical_idx
  ON anime_identity_provider_identifiers (canonical_id);
