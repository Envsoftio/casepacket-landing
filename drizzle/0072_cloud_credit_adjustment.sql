CREATE TABLE cloud_credit_adjustment (
  operation_id TEXT NOT NULL REFERENCES audit_event(id),
  account_id TEXT NOT NULL REFERENCES customer_account(id),
  source_id TEXT NOT NULL,
  request_id TEXT,
  delta_milli INTEGER NOT NULL CHECK (delta_milli <> 0 AND (request_id IS NULL OR delta_milli > 0)),
  PRIMARY KEY (operation_id,source_id),
  FOREIGN KEY (account_id,request_id,source_id) REFERENCES cloud_credit_use(account_id,request_id,source_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX cloud_credit_refund ON cloud_credit_adjustment(account_id,request_id,source_id);
--> statement-breakpoint
CREATE INDEX cloud_adjustment_source ON cloud_credit_adjustment(account_id,source_id);
