ALTER TABLE ai_model RENAME TO _previous_ai_model;
--> statement-breakpoint
ALTER TABLE ai_catalog_variant RENAME TO _previous_ai_catalog_variant;
--> statement-breakpoint
CREATE TABLE ai_model (
  id TEXT PRIMARY KEY NOT NULL,
  record_type TEXT NOT NULL DEFAULT 'model',
  name TEXT,
  mode TEXT,
  artifact_url TEXT,
  artifact_revision TEXT,
  artifact_bytes INTEGER,
  artifact_sha256 TEXT,
  artifact_license TEXT,
  revision INTEGER,
  downloads_enabled INTEGER,
  downloads_updated_at INTEGER,
  downloads_updated_by_user_id TEXT REFERENCES user(id),
  model_id TEXT REFERENCES ai_model(id),
  sha256 TEXT UNIQUE,
  source_revision TEXT,
  bytes INTEGER,
  source_url TEXT,
  license TEXT,
  first_published_at INTEGER,
  desktop_tier TEXT,
  desktop_name TEXT,
  desktop_published_at INTEGER,
  revoked INTEGER NOT NULL DEFAULT 0,
  replacement_variant_id TEXT REFERENCES ai_catalog_variant(id),
  CONSTRAINT ai_model_record_type_check CHECK (
    (record_type = 'model' AND id NOT GLOB 'release:*' AND name IS NOT NULL AND mode IS NOT NULL
      AND revision IS NOT NULL AND model_id IS NULL AND sha256 IS NULL
      AND source_revision IS NULL AND bytes IS NULL AND source_url IS NULL AND license IS NULL
      AND first_published_at IS NULL AND desktop_tier IS NULL AND desktop_name IS NULL
      AND desktop_published_at IS NULL AND revoked = 0 AND replacement_variant_id IS NULL)
    OR
    (record_type = 'release' AND sha256 IS NOT NULL AND id = 'release:' || sha256
      AND model_id IS NOT NULL AND model_id NOT GLOB 'release:*' AND source_revision IS NOT NULL
      AND bytes IS NOT NULL AND source_url IS NOT NULL AND license IS NOT NULL
      AND name IS NULL AND mode IS NULL AND revision IS NULL AND artifact_url IS NULL
      AND artifact_revision IS NULL AND artifact_bytes IS NULL AND artifact_sha256 IS NULL
      AND artifact_license IS NULL AND downloads_enabled IS NULL
      AND downloads_updated_at IS NULL AND downloads_updated_by_user_id IS NULL)
  )
);
--> statement-breakpoint
CREATE INDEX ai_model_release_history_idx ON ai_model(model_id, desktop_published_at)
WHERE record_type = 'release';
--> statement-breakpoint
CREATE TABLE ai_catalog_variant (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL,
  sha256 TEXT NOT NULL REFERENCES ai_model(sha256),
  tier TEXT NOT NULL,
  name TEXT NOT NULL,
  platform TEXT NOT NULL,
  backend TEXT NOT NULL CHECK (backend IN ('metal', 'cpu', 'vulkan')),
  quantization TEXT NOT NULL CHECK (quantization IN ('Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0', 'IQ4_XS')),
  profile TEXT NOT NULL CHECK (json_valid(profile)),
  channel TEXT NOT NULL CHECK (channel IN ('pilot', 'stable')),
  state TEXT NOT NULL CHECK (state IN ('draft', 'approved', 'published', 'retired', 'revoked')),
  legacy INTEGER NOT NULL DEFAULT 0,
  author TEXT REFERENCES user(id),
  approved_by TEXT REFERENCES user(id),
  published_at INTEGER,
  engine_label TEXT CHECK (length(trim(engine_label)) BETWEEN 1 AND 80),
  context_tokens INTEGER CHECK (context_tokens BETWEEN 128 AND 32768),
  kv_bytes_per_token INTEGER CHECK (kv_bytes_per_token BETWEEN 0 AND 16777216),
  min_available_bytes INTEGER CHECK (min_available_bytes BETWEEN 1 AND 549755813888),
  gpu_min_bytes INTEGER CHECK (gpu_min_bytes BETWEEN 0 AND 549755813888),
  cpu_ok INTEGER CHECK (cpu_ok IN (0, 1)),
  gate_results TEXT CHECK (json_valid(gate_results) AND json_type(gate_results) = 'object'),
  eval_run_id TEXT CHECK (length(eval_run_id) BETWEEN 1 AND 128),
  UNIQUE (sha256, tier, platform, backend, channel)
);
--> statement-breakpoint
INSERT INTO ai_model (
  id, name, mode, artifact_url, artifact_revision, artifact_bytes, artifact_sha256, artifact_license,
  revision, downloads_enabled, downloads_updated_at, downloads_updated_by_user_id
)
SELECT id, name, mode, artifact_url, artifact_revision, artifact_bytes, artifact_sha256, artifact_license,
  revision, downloads_enabled, downloads_updated_at, downloads_updated_by_user_id
FROM _previous_ai_model;
--> statement-breakpoint
-- Built-in and historical releases can predate any saved model metadata.
INSERT INTO ai_model (id, name, mode, revision)
SELECT DISTINCT release.model_id, '', '', 0 FROM ai_model_release AS release
WHERE NOT EXISTS (SELECT 1 FROM ai_model AS model WHERE model.id = release.model_id)
ORDER BY release.model_id;
--> statement-breakpoint
-- Keep the relative row order used to break publication timestamp ties.
INSERT INTO ai_model (
  id, record_type, model_id, sha256, source_revision, bytes, source_url, license,
  first_published_at, desktop_tier, desktop_name, desktop_published_at, revoked
)
SELECT 'release:' || sha256, 'release', model_id, sha256, revision, bytes, source_url, license,
  first_published_at, desktop_tier, desktop_name, desktop_published_at, revoked
FROM ai_model_release ORDER BY rowid;
--> statement-breakpoint
INSERT INTO ai_catalog_variant (
  id, model_id, sha256, tier, name, platform, backend, quantization, profile, channel, state,
  legacy, author, approved_by, published_at, engine_label, context_tokens, kv_bytes_per_token,
  min_available_bytes, gpu_min_bytes, cpu_ok, gate_results, eval_run_id
)
SELECT id, model_id, sha256, tier, name, platform, backend, quantization, profile, channel, state,
  legacy, author, approved_by, published_at, engine_label, context_tokens, kv_bytes_per_token,
  min_available_bytes, gpu_min_bytes, cpu_ok, gate_results, eval_run_id
FROM _previous_ai_catalog_variant;
--> statement-breakpoint
UPDATE ai_model AS release SET replacement_variant_id = previous.replacement_variant_id
FROM ai_model_release AS previous
WHERE release.sha256 = previous.sha256 AND previous.replacement_variant_id IS NOT NULL;
--> statement-breakpoint
-- Detach old replacement references after both sides have been copied.
UPDATE ai_model_release SET replacement_variant_id = NULL WHERE replacement_variant_id IS NOT NULL;
--> statement-breakpoint
DROP TABLE _previous_ai_catalog_variant;
--> statement-breakpoint
DROP TABLE ai_model_release;
--> statement-breakpoint
DROP TABLE _previous_ai_model;
--> statement-breakpoint
CREATE TRIGGER ai_catalog_availability_insert AFTER INSERT ON ai_model
WHEN NEW.record_type = 'model' AND NEW.downloads_enabled IS NOT NULL BEGIN
  UPDATE ai_catalog_head SET sequence = sequence + 1,
    issued_at = max(issued_at + 1, NEW.downloads_updated_at) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER ai_catalog_availability_update AFTER UPDATE OF downloads_enabled ON ai_model
WHEN NEW.record_type = 'model' AND NEW.downloads_enabled IS NOT OLD.downloads_enabled BEGIN
  UPDATE ai_catalog_head SET sequence = sequence + 1,
    issued_at = max(issued_at + 1, NEW.downloads_updated_at) WHERE id = 1;
END;
