CREATE INDEX audit_event_actor_type_created_idx ON audit_event (actor_user_id,event_type,created_at);
--> statement-breakpoint
CREATE INDEX organisation_invitation_inviter_created_idx ON organisation_invitation (invited_by_user_id,created_at);
