-- Historical registrations have no reliable source. Keep them unknown.
ALTER TABLE user ADD COLUMN signup_source TEXT;
--> statement-breakpoint
ALTER TABLE user ADD COLUMN signup_entry TEXT;
--> statement-breakpoint
ALTER TABLE user ADD COLUMN signup_cta TEXT;
