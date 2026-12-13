CREATE TABLE ai_reporting_gpu_check (
  installation_id TEXT NOT NULL REFERENCES ai_reporting_installation(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  hour INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  report TEXT NOT NULL CONSTRAINT ai_reporting_gpu_check_report_size CHECK (length(report) <= 6500 AND json_valid(report)),
  PRIMARY KEY (installation_id, id)
);
--> statement-breakpoint
CREATE INDEX ai_reporting_gpu_check_received_idx ON ai_reporting_gpu_check(received_at);
--> statement-breakpoint
CREATE INDEX ai_reporting_gpu_check_hour_idx ON ai_reporting_gpu_check(hour);
