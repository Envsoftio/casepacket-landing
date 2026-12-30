ALTER TABLE licence_plan ADD COLUMN cloud_pass TEXT;
--> statement-breakpoint
ALTER TABLE licence_purchase ADD COLUMN cloud_pass TEXT;
--> statement-breakpoint
ALTER TABLE licence_purchase ADD COLUMN monthly_cloud_credits INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE account_membership ADD COLUMN cloud_cap_milli INTEGER CHECK (cloud_cap_milli >= 0);
--> statement-breakpoint
CREATE TABLE cloud_credit_grant (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES customer_account(id),
  kind TEXT NOT NULL CHECK (kind IN ('student','topup')),
  amount_milli INTEGER NOT NULL CHECK (amount_milli > 0),
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > starts_at),
  revoked_at INTEGER
);
--> statement-breakpoint
CREATE INDEX cloud_credit_expiry ON cloud_credit_grant(account_id,expires_at);
--> statement-breakpoint
CREATE TABLE cloud_credit_use (
  account_id TEXT NOT NULL REFERENCES customer_account(id),
  request_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  period_start INTEGER NOT NULL,
  reserved_milli INTEGER NOT NULL CHECK (reserved_milli > 0),
  charged_milli INTEGER CHECK (charged_milli BETWEEN 0 AND reserved_milli),
  created_at INTEGER NOT NULL,
  settled_at INTEGER,
  CHECK ((settled_at IS NULL) = (charged_milli IS NULL)),
  PRIMARY KEY (account_id,request_id,source_id)
);
--> statement-breakpoint
CREATE INDEX cloud_credit_source ON cloud_credit_use(account_id,source_id);
--> statement-breakpoint
CREATE INDEX cloud_credit_member ON cloud_credit_use(account_id,actor_id,period_start);
