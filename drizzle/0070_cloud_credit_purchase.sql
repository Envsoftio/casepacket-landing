CREATE TABLE cloud_credit_purchase (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES customer_account(id),
  buyer_id TEXT NOT NULL REFERENCES user(id),
  total_amount INTEGER NOT NULL CHECK (total_amount > 0),
  pack_credits INTEGER NOT NULL CHECK (pack_credits > 0),
  status TEXT NOT NULL CHECK (status IN ('pending','paid','expired')),
  link_id TEXT UNIQUE,
  payment_id TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  paid_at INTEGER,
  CHECK ((status = 'paid') = (payment_id IS NOT NULL AND paid_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX cloud_credit_purchase_pending ON cloud_credit_purchase(account_id) WHERE status = 'pending';
--> statement-breakpoint
CREATE INDEX cloud_credit_purchase_account ON cloud_credit_purchase(account_id,paid_at);
