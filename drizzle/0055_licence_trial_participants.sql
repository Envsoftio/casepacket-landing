CREATE TABLE licence_trial_participant (
  account_id TEXT NOT NULL REFERENCES licence_trial(account_id),
  user_id TEXT NOT NULL REFERENCES user(id),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, user_id)
);
--> statement-breakpoint
INSERT INTO licence_trial_participant (account_id, user_id, joined_at)
SELECT t.account_id, t.started_by_user_id, t.started_at
FROM licence_trial t
JOIN customer_account a ON a.id = t.account_id AND a.account_type = 'organisation'
JOIN account_membership m ON m.account_id = t.account_id AND m.user_id = t.started_by_user_id
WHERE m.role IN ('owner', 'admin', 'member');
--> statement-breakpoint
UPDATE licence_computer SET scope_id = 'trial:' || account_id || ':' || user_id
WHERE grant_kind = 'trial';
