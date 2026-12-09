ALTER TABLE ai_model ADD COLUMN execution_enabled INTEGER
  CONSTRAINT ai_model_ocr_execution_check
  CHECK (execution_enabled IS NULL OR (id = 'ocr:paddleocr-vl-1.6' AND execution_enabled IN (0, 1)));
--> statement-breakpoint
ALTER TABLE ai_model ADD COLUMN execution_updated_at INTEGER;
--> statement-breakpoint
ALTER TABLE ai_model ADD COLUMN execution_updated_by_user_id TEXT REFERENCES user(id);
--> statement-breakpoint
DROP TRIGGER ai_catalog_availability_insert;
--> statement-breakpoint
DROP TRIGGER ai_catalog_availability_update;
--> statement-breakpoint
CREATE TRIGGER ai_catalog_availability_insert AFTER INSERT ON ai_model
WHEN NEW.record_type = 'model' AND NEW.id <> 'ocr:paddleocr-vl-1.6' AND NEW.downloads_enabled IS NOT NULL BEGIN
  UPDATE ai_catalog_head SET sequence = sequence + 1,
    issued_at = max(issued_at + 1, NEW.downloads_updated_at) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER ai_catalog_availability_update AFTER UPDATE OF downloads_enabled ON ai_model
WHEN NEW.record_type = 'model' AND NEW.id <> 'ocr:paddleocr-vl-1.6' AND NEW.downloads_enabled IS NOT OLD.downloads_enabled BEGIN
  UPDATE ai_catalog_head SET sequence = sequence + 1,
    issued_at = max(issued_at + 1, NEW.downloads_updated_at) WHERE id = 1;
END;
--> statement-breakpoint
INSERT INTO ai_model (id, name, mode, revision, downloads_enabled, execution_enabled)
SELECT 'ocr:paddleocr-vl-1.6', 'PaddleOCR-VL-1.6', 'Scan recovery', 0,
  coalesce(policy.download_enabled, 0), coalesce(policy.execution_enabled, 0)
FROM (SELECT 1 AS id) AS singleton
LEFT JOIN ocr_recovery_policy AS policy ON policy.id = singleton.id;
--> statement-breakpoint
DROP TABLE ocr_recovery_policy;
