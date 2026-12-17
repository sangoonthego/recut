CREATE TABLE "ai_connections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_connections_check_1" CHECK (length(btrim(("name")::text)) >= 1 AND length(btrim(("name")::text)) <= 100)
);
--> statement-breakpoint
CREATE TABLE "ai_connection_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"connection_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"base_url" varchar(2048) NOT NULL,
	"protocol" varchar(32) NOT NULL,
	"ciphertext" bytea NOT NULL,
	"iv" bytea NOT NULL,
	"auth_tag" bytea NOT NULL,
	"key_version" integer NOT NULL,
	"last4" varchar(4) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_connection_versions_unique_1" UNIQUE("connection_id","revision"),
	CONSTRAINT "ai_connection_versions_check_1" CHECK ("revision" > 0),
	CONSTRAINT "ai_connection_versions_check_2" CHECK ("protocol" IN ('openai_chat_completions', 'openai_responses')),
	CONSTRAINT "ai_connection_versions_check_3" CHECK ("key_version" > 0),
	CONSTRAINT "ai_connection_versions_check_4" CHECK (octet_length("iv") = 12),
	CONSTRAINT "ai_connection_versions_check_5" CHECK (octet_length("auth_tag") = 16),
	CONSTRAINT "ai_connection_versions_check_6" CHECK (octet_length("ciphertext") >= 8 AND octet_length("ciphertext") <= 512),
	CONSTRAINT "ai_connection_versions_check_7" CHECK (length(("last4")::text) = 4),
	CONSTRAINT "ai_connection_versions_check_8" CHECK (("base_url")::text LIKE 'https://%')
);
--> statement-breakpoint
CREATE TABLE "ai_connection_commands" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid NOT NULL,
	"operation" varchar(64) NOT NULL,
	"resource" varchar(128) NOT NULL,
	"request_key" varchar(128) NOT NULL,
	"request_digest" varchar(64) NOT NULL,
	"state" varchar(16) NOT NULL,
	"connection_version_id" uuid,
	"response" jsonb,
	"response_status" integer,
	"reserved_at" timestamp with time zone NOT NULL,
	"outbound_started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_connection_commands_unique_1" UNIQUE("actor_id","operation","resource","request_key"),
	CONSTRAINT "ai_connection_commands_check_1" CHECK ("state" IN ('pending', 'completed', 'in_doubt')),
	CONSTRAINT "ai_connection_commands_check_2" CHECK (("request_digest")::text ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ai_connection_commands_check_3" CHECK (length(("request_key")::text) >= 8 AND length(("request_key")::text) <= 128),
	CONSTRAINT "ai_connection_commands_check_4" CHECK ("expires_at" > "reserved_at"),
	CONSTRAINT "ai_connection_commands_check_5" CHECK (("state" = 'completed' AND "response" IS NOT NULL AND "response_status" IS NOT NULL AND "response_status" >= 200 AND "response_status" <= 599 AND "finished_at" IS NOT NULL) OR ("state" IN ('pending', 'in_doubt') AND "response" IS NULL AND "response_status" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "ai_connection_audit" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" varchar(64) NOT NULL,
	"resource_id" uuid NOT NULL,
	"reason" varchar(500) NOT NULL,
	"metadata" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_connection_audit_check_1" CHECK ("action" IN ('connection.created', 'connection.version_created', 'model.selected', 'project.config_applied')),
	CONSTRAINT "ai_connection_audit_check_2" CHECK (length(btrim(("reason")::text)) >= 10 AND length(btrim(("reason")::text)) <= 500),
	CONSTRAINT "ai_connection_audit_check_3" CHECK (jsonb_typeof("metadata") = 'object')
);
--> statement-breakpoint
CREATE TABLE "ai_model_catalogs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"connection_version_id" uuid NOT NULL,
	"result" varchar(32) NOT NULL,
	"models" jsonb NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_model_catalogs_unique_1" UNIQUE("id","connection_version_id"),
	CONSTRAINT "ai_model_catalogs_check_1" CHECK ("result" IN ('ok', 'auth_rejected', 'quota_limited', 'upstream_unavailable', 'upstream_invalid', 'timeout', 'endpoint_blocked')),
	CONSTRAINT "ai_model_catalogs_check_2" CHECK (jsonb_typeof("models") = 'array'),
	CONSTRAINT "ai_model_catalogs_check_3" CHECK (jsonb_array_length("models") <= 500),
	CONSTRAINT "ai_model_catalogs_check_4" CHECK ("result" = 'ok' OR "models" = '[]'::jsonb)
);
--> statement-breakpoint
CREATE TABLE "ai_model_selections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"connection_version_id" uuid NOT NULL,
	"catalog_id" uuid NOT NULL,
	"model_id" varchar(200) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_model_selections_unique_1" UNIQUE("id","connection_version_id","model_id"),
	CONSTRAINT "ai_model_selections_check_1" CHECK (length(btrim(("name")::text)) >= 1 AND length(btrim(("name")::text)) <= 100),
	CONSTRAINT "ai_model_selections_check_2" CHECK (length(("model_id")::text) >= 1 AND length(("model_id")::text) <= 200)
);
--> statement-breakpoint
CREATE TABLE "ai_model_tests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"selection_id" uuid NOT NULL,
	"mode" varchar(16) NOT NULL,
	"capability" varchar(32),
	"result" varchar(32) NOT NULL,
	"adapter_version" varchar(100) NOT NULL,
	"max_output_tokens" integer NOT NULL,
	"tested_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_model_tests_check_1" CHECK (("mode" = 'smoke' AND "capability" IS NULL) OR ("mode" = 'capability' AND "capability" IS NOT NULL AND "capability" IN ('product_profile', 'creative_angle', 'control_script'))),
	CONSTRAINT "ai_model_tests_check_2" CHECK ("result" IN ('ok', 'auth_rejected', 'quota_limited', 'upstream_unavailable', 'timeout', 'endpoint_blocked', 'protocol_unsupported', 'output_invalid')),
	CONSTRAINT "ai_model_tests_check_3" CHECK ("max_output_tokens" >= 128 AND "max_output_tokens" <= 4096)
);
--> statement-breakpoint
CREATE TABLE "ai_project_configs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"product_profile_selection_id" uuid,
	"creative_angle_selection_id" uuid,
	"control_script_selection_id" uuid,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_project_configs_unique_1" UNIQUE("project_id","revision"),
	CONSTRAINT "ai_project_configs_unique_2" UNIQUE("id","project_id"),
	CONSTRAINT "ai_project_configs_check_1" CHECK ("revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "ai_job_execution_configs" (
	"job_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"config_id" uuid NOT NULL,
	"capability" varchar(32) NOT NULL,
	"selection_id" uuid NOT NULL,
	"connection_version_id" uuid NOT NULL,
	"model_id" varchar(200) NOT NULL,
	"protocol" varchar(32) NOT NULL,
	"base_url" varchar(2048) NOT NULL,
	"adapter_version" varchar(100) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_job_execution_configs_check_1" CHECK ("capability" IN ('product_profile', 'creative_angle', 'control_script')),
	CONSTRAINT "ai_job_execution_configs_check_2" CHECK ("protocol" IN ('openai_chat_completions', 'openai_responses'))
);
--> statement-breakpoint
ALTER TABLE "ai_connections" ADD CONSTRAINT "ai_connections_fk_1" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_connection_versions" ADD CONSTRAINT "ai_connection_versions_fk_1" FOREIGN KEY ("connection_id") REFERENCES "public"."ai_connections"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_connection_versions" ADD CONSTRAINT "ai_connection_versions_fk_2" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_connection_commands" ADD CONSTRAINT "ai_connection_commands_fk_1" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_connection_commands" ADD CONSTRAINT "ai_connection_commands_fk_2" FOREIGN KEY ("connection_version_id") REFERENCES "public"."ai_connection_versions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_connection_audit" ADD CONSTRAINT "ai_connection_audit_fk_1" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_model_catalogs" ADD CONSTRAINT "ai_model_catalogs_fk_1" FOREIGN KEY ("connection_version_id") REFERENCES "public"."ai_connection_versions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_model_selections" ADD CONSTRAINT "ai_model_selections_fk_1" FOREIGN KEY ("connection_version_id") REFERENCES "public"."ai_connection_versions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_model_selections" ADD CONSTRAINT "ai_model_selections_fk_2" FOREIGN KEY ("catalog_id","connection_version_id") REFERENCES "public"."ai_model_catalogs"("id","connection_version_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_model_selections" ADD CONSTRAINT "ai_model_selections_fk_3" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_model_tests" ADD CONSTRAINT "ai_model_tests_fk_1" FOREIGN KEY ("selection_id") REFERENCES "public"."ai_model_selections"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_project_configs" ADD CONSTRAINT "ai_project_configs_fk_1" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_project_configs" ADD CONSTRAINT "ai_project_configs_fk_2" FOREIGN KEY ("product_profile_selection_id") REFERENCES "public"."ai_model_selections"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_project_configs" ADD CONSTRAINT "ai_project_configs_fk_3" FOREIGN KEY ("creative_angle_selection_id") REFERENCES "public"."ai_model_selections"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_project_configs" ADD CONSTRAINT "ai_project_configs_fk_4" FOREIGN KEY ("control_script_selection_id") REFERENCES "public"."ai_model_selections"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_project_configs" ADD CONSTRAINT "ai_project_configs_fk_5" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_job_execution_configs" ADD CONSTRAINT "ai_job_execution_configs_fk_1" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_job_execution_configs" ADD CONSTRAINT "ai_job_execution_configs_fk_2" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_job_execution_configs" ADD CONSTRAINT "ai_job_execution_configs_fk_3" FOREIGN KEY ("config_id","project_id") REFERENCES "public"."ai_project_configs"("id","project_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_job_execution_configs" ADD CONSTRAINT "ai_job_execution_configs_fk_4" FOREIGN KEY ("selection_id","connection_version_id","model_id") REFERENCES "public"."ai_model_selections"("id","connection_version_id","model_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "ai_connections_idx_1" ON "ai_connections" USING btree ("created_at","id");
--> statement-breakpoint
CREATE INDEX "ai_connection_versions_idx_1" ON "ai_connection_versions" USING btree ("connection_id","created_at","id");
--> statement-breakpoint
CREATE INDEX "ai_connection_commands_idx_1" ON "ai_connection_commands" USING btree ("actor_id","reserved_at");
--> statement-breakpoint
CREATE INDEX "ai_connection_commands_idx_2" ON "ai_connection_commands" USING btree ("connection_version_id","reserved_at");
--> statement-breakpoint
CREATE INDEX "ai_connection_audit_idx_1" ON "ai_connection_audit" USING btree ("created_at","id");
--> statement-breakpoint
CREATE INDEX "ai_model_catalogs_idx_1" ON "ai_model_catalogs" USING btree ("connection_version_id","fetched_at","id");
--> statement-breakpoint
CREATE INDEX "ai_model_selections_idx_1" ON "ai_model_selections" USING btree ("created_at","id");
--> statement-breakpoint
CREATE INDEX "ai_model_tests_idx_1" ON "ai_model_tests" USING btree ("selection_id","tested_at","id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."recut_aic_immutable"()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN RAISE EXCEPTION 'AI connection history is immutable' USING ERRCODE = '23514'; END;
$function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."recut_aic_job_identity"()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
 IF NOT EXISTS (
 SELECT 1 FROM jobs j
 JOIN ai_project_configs c ON c.id=NEW.config_id AND c.project_id=j.project_id
 JOIN ai_model_selections s ON s.id=NEW.selection_id
 JOIN ai_connection_versions v ON v.id=s.connection_version_id
 WHERE j.id=NEW.job_id AND j.project_id=NEW.project_id
 AND j.job_type=CASE NEW.capability WHEN 'product_profile' THEN 'PRODUCT_PROFILE' WHEN 'creative_angle' THEN 'CREATIVE_ANGLE' WHEN 'control_script' THEN 'CONTROL_SCRIPT' END
 AND NEW.selection_id=CASE NEW.capability WHEN 'product_profile' THEN c.product_profile_selection_id WHEN 'creative_angle' THEN c.creative_angle_selection_id WHEN 'control_script' THEN c.control_script_selection_id END
 AND NEW.connection_version_id=v.id AND NEW.model_id=s.model_id AND NEW.protocol=v.protocol AND NEW.base_url=v.base_url
 ) THEN RAISE EXCEPTION 'AI Job configuration identity mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$function$;
--> statement-breakpoint
CREATE TRIGGER "ai_connections_immutable_row" BEFORE UPDATE OR DELETE ON "public"."ai_connections" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_connections_immutable_truncate" BEFORE TRUNCATE ON "public"."ai_connections" FOR EACH STATEMENT EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_connection_versions_immutable_row" BEFORE UPDATE OR DELETE ON "public"."ai_connection_versions" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_connection_versions_immutable_truncate" BEFORE TRUNCATE ON "public"."ai_connection_versions" FOR EACH STATEMENT EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_connection_audit_immutable_row" BEFORE UPDATE OR DELETE ON "public"."ai_connection_audit" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_connection_audit_immutable_truncate" BEFORE TRUNCATE ON "public"."ai_connection_audit" FOR EACH STATEMENT EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_model_catalogs_immutable_row" BEFORE UPDATE OR DELETE ON "public"."ai_model_catalogs" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_model_catalogs_immutable_truncate" BEFORE TRUNCATE ON "public"."ai_model_catalogs" FOR EACH STATEMENT EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_model_selections_immutable_row" BEFORE UPDATE OR DELETE ON "public"."ai_model_selections" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_model_selections_immutable_truncate" BEFORE TRUNCATE ON "public"."ai_model_selections" FOR EACH STATEMENT EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_model_tests_immutable_row" BEFORE UPDATE OR DELETE ON "public"."ai_model_tests" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_model_tests_immutable_truncate" BEFORE TRUNCATE ON "public"."ai_model_tests" FOR EACH STATEMENT EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_project_configs_immutable_row" BEFORE UPDATE OR DELETE ON "public"."ai_project_configs" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_project_configs_immutable_truncate" BEFORE TRUNCATE ON "public"."ai_project_configs" FOR EACH STATEMENT EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_job_execution_configs_identity" BEFORE INSERT ON "public"."ai_job_execution_configs" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_job_identity"();
--> statement-breakpoint
CREATE TRIGGER "ai_job_execution_configs_immutable_row" BEFORE UPDATE OR DELETE ON "public"."ai_job_execution_configs" FOR EACH ROW EXECUTE FUNCTION "public"."recut_aic_immutable"();
--> statement-breakpoint
CREATE TRIGGER "ai_job_execution_configs_immutable_truncate" BEFORE TRUNCATE ON "public"."ai_job_execution_configs" FOR EACH STATEMENT EXECUTE FUNCTION "public"."recut_aic_immutable"();
