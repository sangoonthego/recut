CREATE TABLE "admin_audit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_user_id" uuid,
	"actor_kind" varchar(16) NOT NULL,
	"action" varchar(64) NOT NULL,
	"target_user_id" uuid,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"reason" text NOT NULL,
	"request_id" varchar(128),
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "admin_audit_log_actor_kind_check" CHECK ("admin_audit_log"."actor_kind" IN ('user', 'system')),
	CONSTRAINT "admin_audit_log_action_check" CHECK ("admin_audit_log"."action" IN ('user.status_changed', 'user.role_changed')),
	CONSTRAINT "admin_audit_log_reason_check" CHECK (char_length("admin_audit_log"."reason") BETWEEN 10 AND 500),
	CONSTRAINT "admin_audit_log_actor_identity_check" CHECK (("admin_audit_log"."actor_kind" = 'user') = ("admin_audit_log"."actor_user_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_audit_log_created_at_idx" ON "admin_audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_log_target_created_idx" ON "admin_audit_log" USING btree ("target_user_id","created_at");
--> statement-breakpoint
CREATE FUNCTION "public"."admin_audit_log_reject_mutation"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_log is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "admin_audit_log_no_update_delete"
BEFORE UPDATE OR DELETE ON "public"."admin_audit_log"
FOR EACH ROW EXECUTE FUNCTION "public"."admin_audit_log_reject_mutation"();
--> statement-breakpoint
CREATE TRIGGER "admin_audit_log_no_truncate"
BEFORE TRUNCATE ON "public"."admin_audit_log"
FOR EACH STATEMENT EXECUTE FUNCTION "public"."admin_audit_log_reject_mutation"();
