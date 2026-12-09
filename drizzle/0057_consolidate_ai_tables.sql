-- Refuse to discard records if an environment still has data in a retired table.
CREATE TABLE _retired_table_guard (
  ai_catalog_publication INTEGER CONSTRAINT ai_catalog_publication_must_be_empty CHECK (ai_catalog_publication = 0),
  ai_runtime_release INTEGER CONSTRAINT ai_runtime_release_must_be_empty CHECK (ai_runtime_release = 0),
  ai_compatible_profile INTEGER CONSTRAINT ai_compatible_profile_must_be_empty CHECK (ai_compatible_profile = 0),
  trial_installation INTEGER CONSTRAINT trial_installation_must_be_empty CHECK (trial_installation = 0),
  trial_challenge INTEGER CONSTRAINT trial_challenge_must_be_empty CHECK (trial_challenge = 0)
);
--> statement-breakpoint
INSERT INTO _retired_table_guard
SELECT EXISTS (SELECT 1 FROM ai_catalog_publication),
  EXISTS (SELECT 1 FROM ai_runtime_release),
  EXISTS (SELECT 1 FROM ai_compatible_profile),
  EXISTS (SELECT 1 FROM trial_installation),
  EXISTS (SELECT 1 FROM trial_challenge);
--> statement-breakpoint
DROP TABLE _retired_table_guard;
--> statement-breakpoint
DROP TABLE ai_catalog_publication;
--> statement-breakpoint
DROP TABLE ai_compatible_profile;
--> statement-breakpoint
DROP TABLE ai_runtime_release;
--> statement-breakpoint
DROP TABLE trial_installation;
--> statement-breakpoint
DROP TABLE trial_challenge;
--> statement-breakpoint
ALTER TABLE ai_model ADD COLUMN downloads_enabled INTEGER;
--> statement-breakpoint
ALTER TABLE ai_model ADD COLUMN downloads_updated_at INTEGER;
--> statement-breakpoint
ALTER TABLE ai_model ADD COLUMN downloads_updated_by_user_id TEXT REFERENCES user(id);
--> statement-breakpoint
-- Revision zero represents a model with availability settings and no saved metadata.
INSERT INTO ai_model (id, name, mode, revision, downloads_enabled, downloads_updated_at, downloads_updated_by_user_id)
SELECT model_id, '', '', 0, enabled, updated_at, updated_by_user_id FROM ai_model_availability
WHERE true
ON CONFLICT (id) DO UPDATE SET downloads_enabled = excluded.downloads_enabled,
  downloads_updated_at = excluded.downloads_updated_at,
  downloads_updated_by_user_id = excluded.downloads_updated_by_user_id;
--> statement-breakpoint
DROP TABLE ai_model_availability;
--> statement-breakpoint
ALTER TABLE ai_catalog_head DROP COLUMN rollback_from;
--> statement-breakpoint
CREATE TRIGGER ai_catalog_availability_insert AFTER INSERT ON ai_model
WHEN NEW.downloads_enabled IS NOT NULL BEGIN
  UPDATE ai_catalog_head SET sequence = sequence + 1,
    issued_at = max(issued_at + 1, NEW.downloads_updated_at) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER ai_catalog_availability_update AFTER UPDATE OF downloads_enabled ON ai_model
WHEN NEW.downloads_enabled IS NOT OLD.downloads_enabled BEGIN
  UPDATE ai_catalog_head SET sequence = sequence + 1,
    issued_at = max(issued_at + 1, NEW.downloads_updated_at) WHERE id = 1;
END;
--> statement-breakpoint
ALTER TABLE ai_model_release ADD COLUMN revoked INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE ai_model_release ADD COLUMN replacement_variant_id TEXT REFERENCES ai_catalog_variant(id);
--> statement-breakpoint
UPDATE ai_model_release AS release SET revoked = 1, replacement_variant_id = revocation.replacement
FROM ai_catalog_revocation AS revocation WHERE revocation.sha256 = release.sha256;
--> statement-breakpoint
DROP TABLE ai_catalog_revocation;
