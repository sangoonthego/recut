-- AIC-CONTRACT-02 additive logical design; base recut-db-v1.sql stays immutable.
-- Physical migration MUST reject BEFORE UPDATE OR DELETE and BEFORE TRUNCATE on every
-- table except ai_connection_commands. Commands have controlled state transitions/expiry.
-- Physical INSERT guard for ai_job_execution_configs MUST match jobs.project_id,
-- jobs.job_type/capability, config capability binding, and immutable version URL/protocol.
-- Secret AAD binds connection-version UUID + key_version; no raw requests in commands/audit.

CREATE TABLE "ai_connections" (
  "id" uuid NOT NULL PRIMARY KEY,
  "name" varchar(100) NOT NULL,
  "created_by" uuid NOT NULL,
  "created_at" timestamptz NOT NULL,
  CONSTRAINT "ai_connections_check_1" CHECK (length(btrim("name")) BETWEEN 1 AND 100),
  CONSTRAINT "ai_connections_fk_1" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT
);

CREATE INDEX "ai_connections_idx_1" ON "ai_connections" ("created_at", "id");

CREATE TABLE "ai_connection_versions" (
  "id" uuid NOT NULL PRIMARY KEY,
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
  "created_at" timestamptz NOT NULL,
  CONSTRAINT "ai_connection_versions_check_1" CHECK ("revision" > 0),
  CONSTRAINT "ai_connection_versions_check_2" CHECK ("protocol" IN ('openai_chat_completions', 'openai_responses')),
  CONSTRAINT "ai_connection_versions_check_3" CHECK ("key_version" > 0),
  CONSTRAINT "ai_connection_versions_check_4" CHECK (octet_length("iv") = 12),
  CONSTRAINT "ai_connection_versions_check_5" CHECK (octet_length("auth_tag") = 16),
  CONSTRAINT "ai_connection_versions_check_6" CHECK (octet_length("ciphertext") BETWEEN 8 AND 512),
  CONSTRAINT "ai_connection_versions_check_7" CHECK (length("last4") = 4),
  CONSTRAINT "ai_connection_versions_check_8" CHECK ("base_url" LIKE 'https://%'),
  CONSTRAINT "ai_connection_versions_unique_1" UNIQUE ("connection_id", "revision"),
  CONSTRAINT "ai_connection_versions_fk_1" FOREIGN KEY ("connection_id") REFERENCES "ai_connections" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_connection_versions_fk_2" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT
);

CREATE INDEX "ai_connection_versions_idx_1" ON "ai_connection_versions" ("connection_id", "created_at", "id");

CREATE TABLE "ai_model_catalogs" (
  "id" uuid NOT NULL PRIMARY KEY,
  "connection_version_id" uuid NOT NULL,
  "result" varchar(32) NOT NULL,
  "models" jsonb NOT NULL,
  "fetched_at" timestamptz NOT NULL,
  CONSTRAINT "ai_model_catalogs_check_1" CHECK ("result" IN ('ok','auth_rejected','quota_limited','upstream_unavailable','upstream_invalid','timeout','endpoint_blocked')),
  CONSTRAINT "ai_model_catalogs_check_2" CHECK (jsonb_typeof("models") = 'array'),
  CONSTRAINT "ai_model_catalogs_check_3" CHECK (jsonb_array_length("models") <= 500),
  CONSTRAINT "ai_model_catalogs_check_4" CHECK ("result" = 'ok' OR "models" = '[]'::jsonb),
  CONSTRAINT "ai_model_catalogs_unique_1" UNIQUE ("id", "connection_version_id"),
  CONSTRAINT "ai_model_catalogs_fk_1" FOREIGN KEY ("connection_version_id") REFERENCES "ai_connection_versions" ("id") ON DELETE RESTRICT
);

CREATE INDEX "ai_model_catalogs_idx_1" ON "ai_model_catalogs" ("connection_version_id", "fetched_at", "id");

CREATE TABLE "ai_model_selections" (
  "id" uuid NOT NULL PRIMARY KEY,
  "name" varchar(100) NOT NULL,
  "connection_version_id" uuid NOT NULL,
  "catalog_id" uuid NOT NULL,
  "model_id" varchar(200) NOT NULL,
  "created_by" uuid NOT NULL,
  "created_at" timestamptz NOT NULL,
  CONSTRAINT "ai_model_selections_check_1" CHECK (length(btrim("name")) BETWEEN 1 AND 100),
  CONSTRAINT "ai_model_selections_check_2" CHECK (length("model_id") BETWEEN 1 AND 200),
  CONSTRAINT "ai_model_selections_unique_1" UNIQUE ("id", "connection_version_id", "model_id"),
  CONSTRAINT "ai_model_selections_fk_1" FOREIGN KEY ("connection_version_id") REFERENCES "ai_connection_versions" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_model_selections_fk_2" FOREIGN KEY ("catalog_id", "connection_version_id") REFERENCES "ai_model_catalogs" ("id", "connection_version_id") ON DELETE RESTRICT,
  CONSTRAINT "ai_model_selections_fk_3" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT
);

CREATE INDEX "ai_model_selections_idx_1" ON "ai_model_selections" ("created_at", "id");

CREATE TABLE "ai_model_tests" (
  "id" uuid NOT NULL PRIMARY KEY,
  "selection_id" uuid NOT NULL,
  "mode" varchar(16) NOT NULL,
  "capability" varchar(32),
  "result" varchar(32) NOT NULL,
  "adapter_version" varchar(100) NOT NULL,
  "max_output_tokens" integer NOT NULL,
  "tested_at" timestamptz NOT NULL,
  CONSTRAINT "ai_model_tests_check_1" CHECK (("mode" = 'smoke' AND "capability" IS NULL) OR ("mode" = 'capability' AND "capability" IS NOT NULL AND "capability" IN ('product_profile', 'creative_angle', 'control_script'))),
  CONSTRAINT "ai_model_tests_check_2" CHECK ("result" IN ('ok','auth_rejected','quota_limited','upstream_unavailable','timeout','endpoint_blocked','protocol_unsupported','output_invalid')),
  CONSTRAINT "ai_model_tests_check_3" CHECK ("max_output_tokens" BETWEEN 128 AND 4096),
  CONSTRAINT "ai_model_tests_fk_1" FOREIGN KEY ("selection_id") REFERENCES "ai_model_selections" ("id") ON DELETE RESTRICT
);

CREATE INDEX "ai_model_tests_idx_1" ON "ai_model_tests" ("selection_id", "tested_at", "id");

CREATE TABLE "ai_project_configs" (
  "id" uuid NOT NULL PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "revision" integer NOT NULL,
  "product_profile_selection_id" uuid,
  "creative_angle_selection_id" uuid,
  "control_script_selection_id" uuid,
  "updated_by" uuid NOT NULL,
  "created_at" timestamptz NOT NULL,
  CONSTRAINT "ai_project_configs_check_1" CHECK ("revision" > 0),
  CONSTRAINT "ai_project_configs_unique_1" UNIQUE ("project_id", "revision"),
  CONSTRAINT "ai_project_configs_unique_2" UNIQUE ("id", "project_id"),
  CONSTRAINT "ai_project_configs_fk_1" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_project_configs_fk_2" FOREIGN KEY ("product_profile_selection_id") REFERENCES "ai_model_selections" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_project_configs_fk_3" FOREIGN KEY ("creative_angle_selection_id") REFERENCES "ai_model_selections" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_project_configs_fk_4" FOREIGN KEY ("control_script_selection_id") REFERENCES "ai_model_selections" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_project_configs_fk_5" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE RESTRICT
);



CREATE TABLE "ai_job_execution_configs" (
  "job_id" uuid NOT NULL PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "config_id" uuid NOT NULL,
  "capability" varchar(32) NOT NULL,
  "selection_id" uuid NOT NULL,
  "connection_version_id" uuid NOT NULL,
  "model_id" varchar(200) NOT NULL,
  "protocol" varchar(32) NOT NULL,
  "base_url" varchar(2048) NOT NULL,
  "adapter_version" varchar(100) NOT NULL,
  "created_at" timestamptz NOT NULL,
  CONSTRAINT "ai_job_execution_configs_check_1" CHECK ("capability" IN ('product_profile', 'creative_angle', 'control_script')),
  CONSTRAINT "ai_job_execution_configs_check_2" CHECK ("protocol" IN ('openai_chat_completions', 'openai_responses')),
  CONSTRAINT "ai_job_execution_configs_fk_1" FOREIGN KEY ("job_id") REFERENCES "jobs" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_job_execution_configs_fk_2" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_job_execution_configs_fk_3" FOREIGN KEY ("config_id", "project_id") REFERENCES "ai_project_configs" ("id", "project_id") ON DELETE RESTRICT,
  CONSTRAINT "ai_job_execution_configs_fk_4" FOREIGN KEY ("selection_id", "connection_version_id", "model_id") REFERENCES "ai_model_selections" ("id", "connection_version_id", "model_id") ON DELETE RESTRICT
);



CREATE TABLE "ai_connection_commands" (
  "id" uuid NOT NULL PRIMARY KEY,
  "actor_id" uuid NOT NULL,
  "operation" varchar(64) NOT NULL,
  "resource" varchar(128) NOT NULL,
  "request_key" varchar(128) NOT NULL,
  "request_digest" varchar(64) NOT NULL,
  "state" varchar(16) NOT NULL,
  "connection_version_id" uuid,
  "response" jsonb,
  "response_status" integer,
  "reserved_at" timestamptz NOT NULL,
  "outbound_started_at" timestamptz,
  "finished_at" timestamptz,
  "expires_at" timestamptz NOT NULL,
  CONSTRAINT "ai_connection_commands_check_1" CHECK ("state" IN ('pending','completed','in_doubt')),
  CONSTRAINT "ai_connection_commands_check_2" CHECK ("request_digest" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "ai_connection_commands_check_3" CHECK (length("request_key") BETWEEN 8 AND 128),
  CONSTRAINT "ai_connection_commands_check_4" CHECK ("expires_at" > "reserved_at"),
  CONSTRAINT "ai_connection_commands_check_5" CHECK (("state" = 'completed' AND "response" IS NOT NULL AND "response_status" IS NOT NULL AND "response_status" BETWEEN 200 AND 599 AND "finished_at" IS NOT NULL) OR ("state" IN ('pending','in_doubt') AND "response" IS NULL AND "response_status" IS NULL)),
  CONSTRAINT "ai_connection_commands_unique_1" UNIQUE ("actor_id", "operation", "resource", "request_key"),
  CONSTRAINT "ai_connection_commands_fk_1" FOREIGN KEY ("actor_id") REFERENCES "users" ("id") ON DELETE RESTRICT,
  CONSTRAINT "ai_connection_commands_fk_2" FOREIGN KEY ("connection_version_id") REFERENCES "ai_connection_versions" ("id") ON DELETE RESTRICT
);

CREATE INDEX "ai_connection_commands_idx_1" ON "ai_connection_commands" ("actor_id", "reserved_at");
CREATE INDEX "ai_connection_commands_idx_2" ON "ai_connection_commands" ("connection_version_id", "reserved_at");

CREATE TABLE "ai_connection_audit" (
  "id" uuid NOT NULL PRIMARY KEY,
  "actor_id" uuid NOT NULL,
  "action" varchar(64) NOT NULL,
  "resource_id" uuid NOT NULL,
  "reason" varchar(500) NOT NULL,
  "metadata" jsonb NOT NULL,
  "created_at" timestamptz NOT NULL,
  CONSTRAINT "ai_connection_audit_check_1" CHECK ("action" IN ('connection.created','connection.version_created','model.selected','project.config_applied')),
  CONSTRAINT "ai_connection_audit_check_2" CHECK (length(btrim("reason")) BETWEEN 10 AND 500),
  CONSTRAINT "ai_connection_audit_check_3" CHECK (jsonb_typeof("metadata") = 'object'),
  CONSTRAINT "ai_connection_audit_fk_1" FOREIGN KEY ("actor_id") REFERENCES "users" ("id") ON DELETE RESTRICT
);

CREATE INDEX "ai_connection_audit_idx_1" ON "ai_connection_audit" ("created_at", "id");
