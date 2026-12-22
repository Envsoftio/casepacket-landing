-- Earlier installer requests cannot be attributed to a particular workspace.
ALTER TABLE desktop_download ADD COLUMN account_id TEXT REFERENCES customer_account(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX desktop_download_account_user_idx ON desktop_download(account_id, user_id);
