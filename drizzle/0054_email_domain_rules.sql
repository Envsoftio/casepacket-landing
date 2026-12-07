ALTER TABLE user ADD COLUMN canonical_email TEXT;
--> statement-breakpoint
UPDATE user SET canonical_email = (
  SELECT CASE WHEN domain IN ('gmail.com','googlemail.com')
    THEN replace(inbox, '.', '') || '@gmail.com'
    ELSE inbox || '@' || domain END
  FROM (
    SELECT substr(local, 1, instr(local || '+', '+') - 1) AS inbox, domain
    FROM (
      SELECT substr(lower(trim(user.email)), 1, instr(trim(user.email), '@') - 1) AS local,
             substr(lower(trim(user.email)), instr(trim(user.email), '@') + 1) AS domain
    )
  )
) WHERE instr(email, '@') > 0;
--> statement-breakpoint
CREATE INDEX user_canonical_email_idx ON user(canonical_email);
--> statement-breakpoint
CREATE TABLE email_domain_rule (
  domain TEXT PRIMARY KEY NOT NULL,
  rule TEXT NOT NULL CHECK (rule IN ('allow', 'block')),
  reason TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES user(id),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE email_domain_refusal (
  id TEXT PRIMARY KEY NOT NULL,
  domain TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('temporary', 'undeliverable')),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX email_domain_refusal_created_idx ON email_domain_refusal(created_at);
--> statement-breakpoint
CREATE TABLE account_auth_request_limit (
  action TEXT NOT NULL,
  subject_hash TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL,
  PRIMARY KEY (action, subject_hash, window_start)
);
--> statement-breakpoint
CREATE INDEX account_auth_request_limit_window_idx ON account_auth_request_limit(window_start);
