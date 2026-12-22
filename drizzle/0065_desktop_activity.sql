ALTER TABLE ai_reporting_installation ADD COLUMN first_reported_at integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN first_opened_at integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN app_version text;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN app_platform text;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN state_sequence integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN state_received_at integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN matters integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN matters_archived integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN matters_ever_created integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN documents integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN pages integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN bundles integer;
--> statement-breakpoint
ALTER TABLE ai_reporting_event ADD COLUMN reason text;
--> statement-breakpoint
UPDATE ai_reporting_installation SET first_reported_at=coalesce((SELECT min(received_at) FROM ai_reporting_event WHERE installation_id=ai_reporting_installation.id),last_reported_at);
--> statement-breakpoint
CREATE TABLE desktop_activity_day (
 installation_id text NOT NULL REFERENCES ai_reporting_installation(id) ON DELETE CASCADE,
 action text NOT NULL, count integer NOT NULL,
 day integer NOT NULL,
 PRIMARY KEY(installation_id,day,action)
);
--> statement-breakpoint
WITH activity AS (SELECT installation_id,hour,CASE
 WHEN kind='app_feature' THEN feature WHEN kind='app_foreground' THEN 'active_hour'
 WHEN kind='job_requested' THEN 'ai_requested' WHEN kind='job_terminal' AND outcome='failed' THEN 'ai_failed' END action
 FROM ai_reporting_event)
 INSERT INTO desktop_activity_day SELECT installation_id,action,count(*),(hour+5)/24 FROM activity WHERE action IS NOT NULL GROUP BY 1,2,4;
--> statement-breakpoint
CREATE TABLE desktop_activity_total (
 installation_id text NOT NULL REFERENCES ai_reporting_installation(id) ON DELETE CASCADE,
 action text NOT NULL, count integer NOT NULL,
 first_at integer NOT NULL,last_at integer NOT NULL,
 PRIMARY KEY(installation_id,action)
);
--> statement-breakpoint
WITH activity AS (SELECT installation_id,hour,CASE
 WHEN kind='app_feature' THEN feature WHEN kind='app_foreground' THEN 'active_hour'
 WHEN kind='job_requested' THEN 'ai_requested' WHEN kind='job_terminal' AND outcome='failed' THEN 'ai_failed' END action
 FROM ai_reporting_event)
 INSERT INTO desktop_activity_total SELECT installation_id,action,count(*),min(hour)*3600000,max(hour)*3600000 FROM activity WHERE action IS NOT NULL GROUP BY 1,2;
--> statement-breakpoint
CREATE INDEX desktop_day_idx ON desktop_activity_day(day,action,installation_id);
--> statement-breakpoint
CREATE INDEX download_user_idx ON desktop_download(user_id,requested_at);
--> statement-breakpoint
ALTER TABLE user ADD COLUMN confirmed_at integer;
--> statement-breakpoint
ALTER TABLE user ADD COLUMN desktop_sign_in_at integer;
--> statement-breakpoint
UPDATE user SET desktop_sign_in_at=(SELECT min(created_at) FROM (
 SELECT user_id,created_at FROM oauth_refresh_token WHERE client_id='casepacket-desktop'
 UNION ALL SELECT user_id,created_at FROM oauth_access_token WHERE client_id='casepacket-desktop'
) WHERE user_id=user.id);
--> statement-breakpoint
CREATE TRIGGER record_desktop_sign_in AFTER INSERT ON oauth_access_token WHEN NEW.client_id='casepacket-desktop'
BEGIN UPDATE user SET desktop_sign_in_at=NEW.created_at WHERE id=NEW.user_id AND desktop_sign_in_at IS NULL; END;
--> statement-breakpoint
CREATE TRIGGER record_confirmation AFTER UPDATE OF email_verified ON user WHEN NEW.email_verified=1 AND OLD.email_verified=0
BEGIN UPDATE user SET confirmed_at=unixepoch()*1000 WHERE id=NEW.id; END;
--> statement-breakpoint
CREATE INDEX desktop_failure_hour ON ai_reporting_event(hour,installation_id,feature) WHERE reason IS NOT NULL;
--> statement-breakpoint
CREATE INDEX usage_person ON ai_reporting_installation(user_id,account_id);
--> statement-breakpoint
CREATE TRIGGER record_desktop_refresh AFTER INSERT ON oauth_refresh_token WHEN NEW.client_id='casepacket-desktop'
BEGIN UPDATE user SET desktop_sign_in_at=NEW.created_at WHERE id=NEW.user_id AND desktop_sign_in_at IS NULL; END;
--> statement-breakpoint
ALTER TABLE ai_reporting_installation ADD COLUMN first_matter_seen_at integer;
--> statement-breakpoint
CREATE INDEX desktop_ai_outcome_hour ON ai_reporting_event(hour,installation_id,feature,outcome) WHERE kind='job_terminal' AND outcome IN ('failed','completed');
