CREATE TABLE "ai_provider_credential_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"provider" varchar(32) NOT NULL,
	"action" varchar(24) NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"last4_before" varchar(4),
	"last4_after" varchar(4),
	"verified" boolean NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_provider_credential_events_provider_check" CHECK ("ai_provider_credential_events"."provider" IN ('xkiro', 'groq', 'openai', 'gemini')),
	CONSTRAINT "ai_provider_credential_events_action_check" CHECK ("ai_provider_credential_events"."action" IN ('key.set', 'key.removed')),
	CONSTRAINT "ai_provider_credential_events_last4_before_check" CHECK ("ai_provider_credential_events"."last4_before" IS NULL OR char_length("ai_provider_credential_events"."last4_before") = 4),
	CONSTRAINT "ai_provider_credential_events_last4_after_check" CHECK ("ai_provider_credential_events"."last4_after" IS NULL OR char_length("ai_provider_credential_events"."last4_after") = 4),
	CONSTRAINT "ai_provider_credential_events_reason_check" CHECK ("ai_provider_credential_events"."reason" IS NULL OR char_length("ai_provider_credential_events"."reason") BETWEEN 1 AND 500),
	CONSTRAINT "ai_provider_credential_events_set_last4_check" CHECK (("ai_provider_credential_events"."action" = 'key.set') = ("ai_provider_credential_events"."last4_after" IS NOT NULL)),
	CONSTRAINT "ai_provider_credential_events_removed_last4_check" CHECK ("ai_provider_credential_events"."action" <> 'key.removed' OR "ai_provider_credential_events"."last4_before" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "ai_provider_credentials" (
	"provider" varchar(32) PRIMARY KEY NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"iv" "bytea" NOT NULL,
	"auth_tag" "bytea" NOT NULL,
	"key_version" integer NOT NULL,
	"last4" varchar(4) NOT NULL,
	"revision" integer NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_provider_credentials_provider_check" CHECK ("ai_provider_credentials"."provider" IN ('xkiro', 'groq', 'openai', 'gemini')),
	CONSTRAINT "ai_provider_credentials_ciphertext_check" CHECK (octet_length("ai_provider_credentials"."ciphertext") > 0),
	CONSTRAINT "ai_provider_credentials_iv_check" CHECK (octet_length("ai_provider_credentials"."iv") = 12),
	CONSTRAINT "ai_provider_credentials_auth_tag_check" CHECK (octet_length("ai_provider_credentials"."auth_tag") = 16),
	CONSTRAINT "ai_provider_credentials_key_version_check" CHECK ("ai_provider_credentials"."key_version" >= 1),
	CONSTRAINT "ai_provider_credentials_last4_check" CHECK (char_length("ai_provider_credentials"."last4") = 4),
	CONSTRAINT "ai_provider_credentials_revision_check" CHECK ("ai_provider_credentials"."revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "ai_provider_health" (
	"provider" varchar(32) PRIMARY KEY NOT NULL,
	"state" varchar(24) NOT NULL,
	"last_ok_at" timestamp with time zone,
	"last_error_at" timestamp with time zone,
	"last_error_category" varchar(32),
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_provider_health_provider_check" CHECK ("ai_provider_health"."provider" IN ('xkiro', 'groq', 'openai', 'gemini')),
	CONSTRAINT "ai_provider_health_state_check" CHECK ("ai_provider_health"."state" IN ('ok', 'auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured')),
	CONSTRAINT "ai_provider_health_error_category_check" CHECK ("ai_provider_health"."last_error_category" IS NULL OR "ai_provider_health"."last_error_category" IN ('auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured')),
	CONSTRAINT "ai_provider_health_error_pair_check" CHECK (("ai_provider_health"."last_error_at" IS NULL) = ("ai_provider_health"."last_error_category" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "ai_provider_credential_events" ADD CONSTRAINT "ai_provider_credential_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_provider_credentials" ADD CONSTRAINT "ai_provider_credentials_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_provider_credential_events_provider_created_idx" ON "ai_provider_credential_events" USING btree ("provider","created_at");
--> statement-breakpoint
CREATE FUNCTION "public"."ai_provider_credential_events_reject_mutation"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ai_provider_credential_events is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "ai_provider_credential_events_no_update_delete"
BEFORE UPDATE OR DELETE ON "public"."ai_provider_credential_events"
FOR EACH ROW EXECUTE FUNCTION "public"."ai_provider_credential_events_reject_mutation"();
--> statement-breakpoint
CREATE TRIGGER "ai_provider_credential_events_no_truncate"
BEFORE TRUNCATE ON "public"."ai_provider_credential_events"
FOR EACH STATEMENT EXECUTE FUNCTION "public"."ai_provider_credential_events_reject_mutation"();