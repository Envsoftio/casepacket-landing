ALTER TABLE ai_catalog_variant ADD COLUMN engine_label TEXT CHECK (length(trim(engine_label)) BETWEEN 1 AND 80);
--> statement-breakpoint
ALTER TABLE ai_catalog_variant ADD COLUMN context_tokens INTEGER CHECK (context_tokens BETWEEN 128 AND 32768);
--> statement-breakpoint
ALTER TABLE ai_catalog_variant ADD COLUMN kv_bytes_per_token INTEGER CHECK (kv_bytes_per_token BETWEEN 0 AND 16777216);
--> statement-breakpoint
ALTER TABLE ai_catalog_variant ADD COLUMN min_available_bytes INTEGER CHECK (min_available_bytes BETWEEN 1 AND 549755813888);
--> statement-breakpoint
ALTER TABLE ai_catalog_variant ADD COLUMN gpu_min_bytes INTEGER CHECK (gpu_min_bytes BETWEEN 0 AND 549755813888);
--> statement-breakpoint
ALTER TABLE ai_catalog_variant ADD COLUMN cpu_ok INTEGER CHECK (cpu_ok IN (0, 1));
--> statement-breakpoint
ALTER TABLE ai_catalog_variant ADD COLUMN gate_results TEXT CHECK (json_valid(gate_results) AND json_type(gate_results) = 'object');
--> statement-breakpoint
ALTER TABLE ai_catalog_variant ADD COLUMN eval_run_id TEXT CHECK (length(eval_run_id) BETWEEN 1 AND 128);
--> statement-breakpoint
-- Copy recorded values. Existing releases keep their aggregate memory profiles.
UPDATE ai_catalog_variant SET engine_label = name,
  context_tokens = json_extract(profile, '$.contextProfiles.default');
--> statement-breakpoint
UPDATE ai_catalog_head SET sequence = sequence + 1, issued_at = max(issued_at + 1, unixepoch() * 1000)
WHERE id = 1;
