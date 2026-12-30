CREATE TABLE licence_adjustment (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES customer_account(id),
  buyer_id TEXT NOT NULL REFERENCES user(id),
  change_quote TEXT NOT NULL CHECK (json_valid(change_quote)),
  total_amount INTEGER NOT NULL CHECK (total_amount > 0),
  status TEXT NOT NULL CHECK (status IN ('pending','paid','expired','review')),
  link_id TEXT UNIQUE,
  payment_id TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  paid_at INTEGER,
  CHECK ((status IN ('paid','review')) = (payment_id IS NOT NULL AND paid_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX licence_adjustment_open ON licence_adjustment(account_id) WHERE status IN ('pending','review');
--> statement-breakpoint
CREATE INDEX licence_adjustment_account ON licence_adjustment(account_id,paid_at);
