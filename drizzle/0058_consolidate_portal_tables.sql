-- Refuse to discard billing history or trial participants without a matching membership.
CREATE TABLE _portal_consolidation_guard (
  subscriptions INTEGER CONSTRAINT legacy_licence_subscription_must_be_empty CHECK (subscriptions = 0),
  events INTEGER CONSTRAINT legacy_payment_event_must_be_empty CHECK (events = 0),
  participants INTEGER CONSTRAINT trial_participants_require_membership CHECK (participants = 0)
);
--> statement-breakpoint
INSERT INTO _portal_consolidation_guard
SELECT EXISTS (SELECT 1 FROM legacy_licence_subscription), EXISTS (SELECT 1 FROM legacy_payment_event),
  EXISTS (SELECT 1 FROM licence_trial_participant p
    WHERE NOT EXISTS (SELECT 1 FROM account_membership m WHERE m.account_id = p.account_id AND m.user_id = p.user_id));
--> statement-breakpoint
DROP TABLE _portal_consolidation_guard;
--> statement-breakpoint
DROP TABLE legacy_licence_subscription;
--> statement-breakpoint
DROP TABLE legacy_payment_event;
--> statement-breakpoint
ALTER TABLE account_membership ADD COLUMN trial_joined_at INTEGER;
--> statement-breakpoint
UPDATE account_membership AS membership SET trial_joined_at = participant.joined_at
FROM licence_trial_participant AS participant
WHERE participant.account_id = membership.account_id AND participant.user_id = membership.user_id;
--> statement-breakpoint
DROP TABLE licence_trial_participant;
--> statement-breakpoint
ALTER TABLE user ADD COLUMN welcome_email_attempted_at INTEGER;
--> statement-breakpoint
ALTER TABLE user ADD COLUMN welcome_email_sent_at INTEGER;
--> statement-breakpoint
UPDATE user SET welcome_email_attempted_at = welcome.attempted_at, welcome_email_sent_at = welcome.sent_at
FROM account_welcome_email AS welcome WHERE welcome.user_id = user.id;
--> statement-breakpoint
DROP TABLE account_welcome_email;
--> statement-breakpoint
-- Auth keeps a row for each recent time window. Other limits keep the latest window in slot zero.
CREATE TABLE request_limit (
  scope TEXT NOT NULL CONSTRAINT request_limit_scope_check CHECK (scope IN (
    'auth_signin', 'auth_signup', 'auth_verification', 'desktop_licence_user',
    'desktop_licence_account', 'download_link_email', 'vault_recovery'
  )),
  subject_id TEXT NOT NULL,
  user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  window_key INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL,
  PRIMARY KEY (scope, subject_id, window_key),
  CONSTRAINT request_limit_window_key_check CHECK (window_key = CASE WHEN scope IN ('auth_signin', 'auth_signup', 'auth_verification')
    THEN window_start ELSE 0 END),
  CONSTRAINT request_limit_user_check CHECK (CASE WHEN scope IN ('download_link_email', 'vault_recovery')
    THEN user_id IS subject_id ELSE user_id IS NULL END),
  CONSTRAINT request_limit_download_count_check CHECK (scope <> 'download_link_email' OR request_count BETWEEN 1 AND 3)
);
--> statement-breakpoint
CREATE INDEX request_limit_auth_window_idx ON request_limit(window_start)
WHERE scope IN ('auth_signin', 'auth_signup', 'auth_verification');
--> statement-breakpoint
CREATE INDEX request_limit_user_idx ON request_limit(user_id) WHERE user_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO request_limit (scope, subject_id, window_key, window_start, request_count)
SELECT 'auth_' || action, subject_hash, window_start, window_start, request_count
FROM account_auth_request_limit;
--> statement-breakpoint
INSERT INTO request_limit (scope, subject_id, window_start, request_count)
SELECT 'desktop_licence_' || scope, subject_id, window_start * 3600000, request_count
FROM desktop_licence_request_limit;
--> statement-breakpoint
INSERT INTO request_limit (scope, subject_id, user_id, window_start, request_count)
SELECT 'download_link_email', user_id, user_id, calendar_day * 86400000, request_count
FROM download_link_email_limit;
--> statement-breakpoint
INSERT INTO request_limit (scope, subject_id, user_id, window_start, request_count)
SELECT 'vault_recovery', user_id, user_id, window_started_at, attempts
FROM vault_recovery_attempt;
--> statement-breakpoint
DROP TABLE account_auth_request_limit;
--> statement-breakpoint
DROP TABLE desktop_licence_request_limit;
--> statement-breakpoint
DROP TABLE download_link_email_limit;
--> statement-breakpoint
DROP TABLE vault_recovery_attempt;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN inventory_consent_version INTEGER;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN inventory_sequence INTEGER;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN inventory_hour INTEGER;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN inventory_received_at INTEGER;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN inventory_ai_enabled INTEGER;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN inventory_platform TEXT;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN inventory_releases TEXT;
--> statement-breakpoint
UPDATE ai_reporting_installation AS installation SET
  inventory_consent_version = inventory.consent_version,
  inventory_sequence = inventory.sequence,
  inventory_hour = inventory.hour,
  inventory_received_at = inventory.received_at,
  inventory_ai_enabled = inventory.ai_enabled,
  inventory_platform = inventory.platform,
  inventory_releases = inventory.releases
FROM ai_reporting_inventory AS inventory WHERE inventory.installation_id = installation.id;
--> statement-breakpoint
DROP TABLE ai_reporting_inventory;
--> statement-breakpoint
CREATE INDEX ai_reporting_inventory_retention_idx ON ai_reporting_installation(inventory_received_at)
WHERE inventory_received_at IS NOT NULL;
