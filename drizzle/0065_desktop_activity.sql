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
