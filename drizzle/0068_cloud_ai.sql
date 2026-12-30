CREATE TABLE cloud_request (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  matter_ref TEXT NOT NULL,
  feature TEXT NOT NULL,
  created_ms INTEGER NOT NULL,
  status TEXT NOT NULL CONSTRAINT cloud_request_status CHECK(status IN ('reserved','complete','failed')),
  submitted TEXT NOT NULL,
  delivered TEXT
);
--> statement-breakpoint
CREATE INDEX cloud_request_account ON cloud_request(account_id);
--> statement-breakpoint
CREATE INDEX cloud_request_created ON cloud_request(created_ms,id);
--> statement-breakpoint
CREATE TABLE cloud_call (
  request_id TEXT NOT NULL REFERENCES cloud_request(id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL DEFAULT 1 CONSTRAINT cloud_call_ordinal CHECK (ordinal > 0),
  input_tokens INTEGER,
  cached_tokens INTEGER,
  output_tokens INTEGER,
  reasoning_tokens INTEGER,
  estimated_micro_inr INTEGER,
  latency_ms INTEGER,
  model TEXT NOT NULL,
  sent TEXT NOT NULL,
  received TEXT,
  PRIMARY KEY (request_id, ordinal)
);
