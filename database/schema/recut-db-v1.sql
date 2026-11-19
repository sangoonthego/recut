CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE "users" (
  "id" uuid PRIMARY KEY,
  "email" varchar(255) UNIQUE NOT NULL,
  "full_name" varchar(255),
  "role" varchar(32),
  "avatar_url" text,
  "status" varchar(24),
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

-- Admin P0 audit metadata (ADMIN-PLAN-01 DB-01).
-- DB-02: BEFORE UPDATE OR DELETE (row-level) and BEFORE TRUNCATE (statement-level)
-- are physical migration requirements, not part of the logical schema.
CREATE TABLE "admin_audit_log" (
  "id" uuid PRIMARY KEY,
  "actor_user_id" uuid,
  "actor_kind" varchar(16) NOT NULL CHECK ("actor_kind" IN ('user', 'system')),
  "action" varchar(64) NOT NULL CHECK ("action" IN ('user.status_changed', 'user.role_changed')),
  "target_user_id" uuid,
  "before" jsonb NOT NULL,
  "after" jsonb NOT NULL,
  "reason" text NOT NULL CHECK (char_length("reason") BETWEEN 10 AND 500),
  "request_id" varchar(128),
  "created_at" timestamptz NOT NULL,
  CHECK (("actor_kind" = 'user') = ("actor_user_id" IS NOT NULL))
);

-- AI provider credential & health metadata (AI-KEYS-PLAN-01 / AIK-CONTRACT-02).
-- Encrypted keys only (AES-256-GCM, AAD = provider + key_version; master key RECUT_CREDENTIAL_KEY in env, never in DB).
-- ai_provider_credential_events append-only enforcement: BEFORE UPDATE OR DELETE (row-level) and
-- BEFORE TRUNCATE (statement-level) triggers are physical migration requirements, not part of the logical schema.
CREATE TABLE "ai_provider_credentials" (
  "provider" varchar(32) PRIMARY KEY CHECK ("provider" IN ('xkiro', 'groq', 'openai', 'gemini')),
  "ciphertext" bytea NOT NULL CHECK (octet_length("ciphertext") > 0),
  "iv" bytea NOT NULL CHECK (octet_length("iv") = 12),
  "auth_tag" bytea NOT NULL CHECK (octet_length("auth_tag") = 16),
  "key_version" integer NOT NULL CHECK ("key_version" >= 1),
  "last4" varchar(4) NOT NULL CHECK (char_length("last4") = 4),
  "revision" integer NOT NULL CHECK ("revision" >= 1),
  "updated_by" uuid NOT NULL,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "ai_provider_credential_events" (
  "id" uuid PRIMARY KEY,
  "provider" varchar(32) NOT NULL CHECK ("provider" IN ('xkiro', 'groq', 'openai', 'gemini')),
  "action" varchar(24) NOT NULL CHECK ("action" IN ('key.set', 'key.removed')),
  "actor_user_id" uuid NOT NULL,
  "last4_before" varchar(4) CHECK ("last4_before" IS NULL OR char_length("last4_before") = 4),
  "last4_after" varchar(4) CHECK ("last4_after" IS NULL OR char_length("last4_after") = 4),
  "verified" boolean NOT NULL,
  "reason" text CHECK ("reason" IS NULL OR char_length("reason") BETWEEN 1 AND 500),
  "created_at" timestamptz NOT NULL,
  CHECK (("action" = 'key.set') = ("last4_after" IS NOT NULL)),
  CHECK ("action" <> 'key.removed' OR "last4_before" IS NOT NULL)
);

CREATE TABLE "ai_provider_health" (
  "provider" varchar(32) PRIMARY KEY CHECK ("provider" IN ('xkiro', 'groq', 'openai', 'gemini')),
  "state" varchar(24) NOT NULL CHECK ("state" IN ('ok', 'auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured')),
  "last_ok_at" timestamptz,
  "last_error_at" timestamptz,
  "last_error_category" varchar(32) CHECK ("last_error_category" IS NULL OR "last_error_category" IN ('auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured')),
  "updated_at" timestamptz NOT NULL,
  CHECK (("last_error_at" IS NULL) = ("last_error_category" IS NULL))
);

CREATE TABLE "projects" (
  "id" uuid PRIMARY KEY,
  "owner_user_id" uuid NOT NULL,
  "idempotency_key" varchar(128) NOT NULL,
  "title" varchar(255) NOT NULL,
  "description" text,
  "status" varchar(32),
  "current_stage" varchar(32),
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "assets" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "uploaded_by" uuid,
  "asset_type" varchar(24),
  "storage_provider" varchar(32),
  "storage_key" text NOT NULL,
  "original_filename" text,
  "mime_type" varchar(128) NOT NULL,
  "size_bytes" bigint NOT NULL,
  "width" integer,
  "height" integer,
  "duration_ms" integer,
  "checksum" varchar(128),
  "status" varchar(24),
  "metadata" jsonb,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "jobs" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "job_type" varchar(64) NOT NULL,
  "target_type" varchar(64),
  "target_id" uuid,
  "status" varchar(32) NOT NULL,
  "stage" varchar(32),
  "idempotency_key" varchar(128) NOT NULL,
  "payload" jsonb,
  "result" jsonb,
  "attempt" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 3 NOT NULL,
  "error_code" varchar(64),
  "error_message" text,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL,
  "started_at" timestamptz,
  "completed_at" timestamptz
);

CREATE TABLE "ai_runs" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "job_id" uuid,
  "capability" varchar(64),
  "provider" varchar(64),
  "model" varchar(128),
  "model_version" varchar(128),
  "prompt_version" varchar(64),
  "input_snapshot" jsonb,
  "output_snapshot" jsonb,
  "config" jsonb,
  "status" varchar(24),
  "latency_ms" integer,
  "cost_metadata" jsonb,
  "error_code" varchar(64),
  "created_at" timestamptz NOT NULL,
  "completed_at" timestamptz
);

CREATE TABLE "products" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid UNIQUE NOT NULL,
  "name" varchar(255),
  "brand" varchar(255),
  "category" varchar(64),
  "price_amount" bigint,
  "price_currency" char(3),
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL,
  CONSTRAINT "products_price_pair_check" CHECK (("price_amount" IS NULL) = ("price_currency" IS NULL)),
  CONSTRAINT "products_price_amount_check" CHECK ("price_amount" IS NULL OR ("price_amount" >= 0 AND "price_amount" <= 1000000000000)),
  CONSTRAINT "products_price_currency_check" CHECK ("price_currency" IS NULL OR "price_currency" ~ '^[A-Z]{3}$')
);

CREATE TABLE "product_sources" (
  "id" uuid PRIMARY KEY,
  "product_id" uuid NOT NULL,
  "source_type" varchar(24),
  "source_url" text,
  "raw_payload" jsonb,
  "scrape_status" varchar(24),
  "created_by" uuid,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "product_media" (
  "id" uuid PRIMARY KEY,
  "product_id" uuid NOT NULL,
  "asset_id" uuid NOT NULL,
  "role" varchar(32),
  "sort_order" integer DEFAULT 0,
  "idempotency_key" varchar(128),
  "created_at" timestamptz NOT NULL,
  CONSTRAINT "product_media_product_idempotency_unique" UNIQUE ("product_id", "idempotency_key"),
  CONSTRAINT "product_media_idempotency_key_check" CHECK ("idempotency_key" IS NULL OR "idempotency_key" ~ '^[a-zA-Z0-9_-]{1,128}$')
);

CREATE TABLE "product_profile_versions" (
  "id" uuid PRIMARY KEY,
  "product_id" uuid NOT NULL,
  "version_no" integer NOT NULL,
  "status" varchar(24),
  "name" varchar(255),
  "brand" varchar(255),
  "category" varchar(64),
  "description" text,
  "benefits" jsonb,
  "usps" jsonb,
  "ingredients" jsonb,
  "claims" jsonb,
  "target_audience" text,
  "missing_fields" jsonb,
  "source_trace" jsonb,
  "ai_run_id" uuid,
  "confirmed_by" uuid,
  "confirmed_at" timestamptz,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "creative_setup_versions" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "version_no" integer NOT NULL,
  "platform" varchar(32),
  "objective" varchar(64),
  "language" varchar(16),
  "tone" varchar(64),
  "duration_sec" integer,
  "aspect_ratio" varchar(16),
  "voice_config" jsonb,
  "brand_constraints" jsonb,
  "extra_constraints" jsonb,
  "status" varchar(24),
  "created_by" uuid,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "creative_angles" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "setup_version_id" uuid,
  "batch_no" integer,
  "rank_no" integer,
  "name" varchar(255),
  "description" text,
  "rationale" text,
  "status" varchar(24),
  "ai_run_id" uuid,
  "selected_by" uuid,
  "selected_at" timestamptz,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "scripts" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "angle_id" uuid,
  "parent_script_id" uuid,
  "version_no" integer NOT NULL,
  "role" varchar(24),
  "status" varchar(24),
  "language" varchar(16) NOT NULL,
  "features" jsonb,
  "claims_used" jsonb,
  "ai_run_id" uuid,
  "confirmed_by" uuid,
  "confirmed_at" timestamptz,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "script_scenes" (
  "id" uuid PRIMARY KEY,
  "script_id" uuid NOT NULL,
  "sort_order" integer NOT NULL,
  "start_ms" integer NOT NULL,
  "end_ms" integer NOT NULL,
  "functional_role" varchar(32),
  "voice_over" text,
  "text_overlay" text,
  "visual_direction" text,
  "product_state" jsonb,
  "metadata" jsonb,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "patterns" (
  "id" uuid PRIMARY KEY,
  "category" varchar(64),
  "objective" varchar(64),
  "platform" varchar(32),
  "structure" jsonb,
  "summary" text,
  "source_type" varchar(32),
  "source_ref" text,
  "provenance" jsonb,
  "performance_prior" jsonb,
  "is_active" boolean DEFAULT true,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "pattern_embeddings" (
  "id" uuid PRIMARY KEY,
  "pattern_id" uuid NOT NULL,
  "embedding" vector,
  "embedding_model" varchar(128) NOT NULL,
  "model_version" varchar(128),
  "embedding_dim" integer NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "pattern_retrievals" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "pattern_id" uuid NOT NULL,
  "ai_run_id" uuid,
  "query_context" jsonb,
  "similarity_score" numeric(8,6),
  "rerank_score" numeric(8,6),
  "rank_no" integer NOT NULL,
  "reason" text,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "intervention_candidates" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "control_script_id" uuid NOT NULL,
  "batch_no" integer,
  "rank_no" integer,
  "intervention_type" varchar(64),
  "target" varchar(64),
  "current_value" jsonb,
  "proposed_value" jsonb,
  "observation" text,
  "hypothesis" text,
  "confidence" numeric(5,4),
  "status" varchar(24),
  "ai_run_id" uuid,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "evidence_items" (
  "id" uuid PRIMARY KEY,
  "intervention_candidate_id" uuid NOT NULL,
  "evidence_type" varchar(32),
  "content" text NOT NULL,
  "source_type" varchar(32),
  "source_ref" text,
  "weight" numeric(5,4),
  "metadata" jsonb,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "experiments" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "control_script_id" uuid NOT NULL,
  "intervention_candidate_id" uuid NOT NULL,
  "hypothesis" text NOT NULL,
  "changed_variable" varchar(64) NOT NULL,
  "changed_from" jsonb NOT NULL,
  "changed_to" jsonb NOT NULL,
  "locked_variables" jsonb NOT NULL,
  "status" varchar(24),
  "created_by" uuid,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "variants" (
  "id" uuid PRIMARY KEY,
  "experiment_id" uuid NOT NULL,
  "parent_variant_id" uuid,
  "label" varchar(16),
  "kind" varchar(24),
  "version_no" integer NOT NULL,
  "status" varchar(24),
  "script_id" uuid,
  "change_spec" jsonb,
  "locked_snapshot" jsonb,
  "ai_run_id" uuid,
  "regenerate_note" text,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "variant_validations" (
  "id" uuid PRIMARY KEY,
  "variant_id" uuid NOT NULL,
  "status" varchar(16),
  "changed_variable_valid" boolean NOT NULL,
  "locked_variables_valid" boolean NOT NULL,
  "brand_constraints_valid" boolean NOT NULL,
  "technical_valid" boolean NOT NULL,
  "details" jsonb,
  "ai_run_id" uuid,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "renders" (
  "id" uuid PRIMARY KEY,
  "variant_id" uuid NOT NULL,
  "job_id" uuid,
  "status" varchar(24),
  "asset_id" uuid,
  "thumbnail_asset_id" uuid,
  "duration_ms" integer,
  "aspect_ratio" varchar(16),
  "render_config" jsonb,
  "error_code" varchar(64),
  "error_message" text,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "exports" (
  "id" uuid PRIMARY KEY,
  "project_id" uuid NOT NULL,
  "experiment_id" uuid,
  "kind" varchar(32),
  "asset_id" uuid,
  "metadata" jsonb,
  "target_platform" varchar(32),
  "status" varchar(24),
  "expires_at" timestamptz,
  "created_by" uuid,
  "created_at" timestamptz NOT NULL
);

CREATE UNIQUE INDEX ON "product_media" ("product_id", "asset_id");

CREATE UNIQUE INDEX "product_media_one_hero_per_product_idx" ON "product_media" USING btree ("product_id") WHERE "product_media"."role" = 'hero';

CREATE UNIQUE INDEX ON "projects" ("owner_user_id", "idempotency_key");

CREATE UNIQUE INDEX ON "jobs" ("project_id", "job_type", "idempotency_key");

CREATE UNIQUE INDEX ON "product_profile_versions" ("product_id", "version_no");

CREATE UNIQUE INDEX ON "creative_setup_versions" ("project_id", "version_no");

CREATE UNIQUE INDEX ON "script_scenes" ("script_id", "sort_order");

CREATE UNIQUE INDEX ON "variants" ("experiment_id", "label", "version_no");

CREATE INDEX "admin_audit_log_created_at_idx" ON "admin_audit_log" ("created_at");

CREATE INDEX "admin_audit_log_target_created_idx" ON "admin_audit_log" ("target_user_id", "created_at");

CREATE INDEX "ai_provider_credential_events_provider_created_idx" ON "ai_provider_credential_events" ("provider", "created_at");

COMMENT ON TABLE "ai_provider_credentials" IS 'Encrypted active AI provider API keys (AES-256-GCM; AAD = provider + key_version; master key RECUT_CREDENTIAL_KEY in env).';

COMMENT ON TABLE "ai_provider_credential_events" IS 'Append-only audit log of AI provider key changes; physical migration adds row-level BEFORE UPDATE OR DELETE and statement-level BEFORE TRUNCATE triggers.';

COMMENT ON TABLE "ai_provider_health" IS 'Latest observed health state per AI provider, including env-configured keys; stores error category only, never provider body or raw HTTP.';

COMMENT ON TABLE "users" IS 'User account.';

COMMENT ON COLUMN "users"."role" IS 'marketer | reviewer | admin';

COMMENT ON COLUMN "users"."status" IS 'active | disabled';

COMMENT ON TABLE "projects" IS 'Main container for one ReCut Generation Mode pipeline.';

COMMENT ON COLUMN "projects"."status" IS 'DRAFT | PRODUCT_READY | PROFILE_CONFIRMED | SETUP_READY | ANGLE_SELECTED | SCRIPT_CONFIRMED | VARIANTS_READY | RENDERED | EXPORTED | FAILED | ARCHIVED';

COMMENT ON COLUMN "projects"."current_stage" IS 'Current Generation Mode stage 1-7';

COMMENT ON TABLE "assets" IS 'Media metadata only. Binary files live in Object Storage.';

COMMENT ON COLUMN "assets"."asset_type" IS 'image | video | audio | thumbnail | json | export';

COMMENT ON COLUMN "assets"."storage_provider" IS 's3 | gdrive | local | other';

COMMENT ON COLUMN "assets"."status" IS 'pending | ready | failed | deleted';

COMMENT ON TABLE "jobs" IS 'Durable asynchronous/background jobs with retry and idempotency.';

COMMENT ON COLUMN "jobs"."status" IS 'QUEUED | RUNNING | SUCCEEDED | FAILED_RETRYABLE | FAILED_FINAL | CANCELLED';

COMMENT ON COLUMN "jobs"."stage" IS 'ANALYZING | PLANNING | GENERATING | VALIDATING | RENDERING etc.';

COMMENT ON TABLE "ai_runs" IS 'AI provenance: records which model/config/input created an output.';

COMMENT ON COLUMN "ai_runs"."capability" IS 'PRODUCT_INTELLIGENCE | CREATIVE_ANGLE | SCRIPT_GENERATION | VARIANT_PLANNING | CONTROLLED_VIDEO_GENERATION | VARIANT_VALIDATION etc.';

COMMENT ON COLUMN "ai_runs"."status" IS 'running | succeeded | failed';

COMMENT ON TABLE "products" IS 'Product identity. database_v1 assumes one product per project.';

COMMENT ON COLUMN "products"."category" IS 'serum | sunscreen | moisturizer | anti-aging | acne treatment | cosmetics';

COMMENT ON TABLE "product_sources" IS 'Original source/input used to construct Product Profile.';

COMMENT ON COLUMN "product_sources"."source_type" IS 'url | manual | upload';

COMMENT ON TABLE "product_media" IS 'Links product to uploaded/extracted media assets.';

COMMENT ON COLUMN "product_media"."role" IS 'hero | gallery | demo | extra_upload';

COMMENT ON TABLE "product_profile_versions" IS 'Versioned Product Profile generated by AI and reviewed by user.';

COMMENT ON COLUMN "product_profile_versions"."status" IS 'draft | approved | superseded';

COMMENT ON COLUMN "product_profile_versions"."source_trace" IS 'Field/source provenance.';

COMMENT ON TABLE "creative_setup_versions" IS 'Versioned Generation creative configuration.';

COMMENT ON COLUMN "creative_setup_versions"."platform" IS 'TikTok | Meta | YouTube | other';

COMMENT ON COLUMN "creative_setup_versions"."objective" IS 'conversion | awareness | traffic etc.';

COMMENT ON COLUMN "creative_setup_versions"."aspect_ratio" IS 'Example: 9:16';

COMMENT ON COLUMN "creative_setup_versions"."status" IS 'draft | approved | superseded';

COMMENT ON TABLE "creative_angles" IS 'Creative Angle candidates generated by AI; user selects one.';

COMMENT ON COLUMN "creative_angles"."status" IS 'candidate | selected | rejected';

COMMENT ON TABLE "scripts" IS 'One row represents one Script version.';

COMMENT ON COLUMN "scripts"."parent_script_id" IS 'Self-reference for version lineage.';

COMMENT ON COLUMN "scripts"."role" IS 'control | variant';

COMMENT ON COLUMN "scripts"."status" IS 'draft | confirmed | superseded';

COMMENT ON COLUMN "scripts"."features" IS 'Hook, product reveal, demo, proof, CTA, etc.';

COMMENT ON TABLE "script_scenes" IS 'Scene-level Functional Timeline representation.';

COMMENT ON COLUMN "script_scenes"."functional_role" IS 'hook | problem | solution | product_reveal | demo | proof | testimonial | offer | CTA';

COMMENT ON COLUMN "script_scenes"."product_state" IS 'Product visible/hidden/framing state.';

COMMENT ON TABLE "patterns" IS 'Reference corpus used by Pattern Memory.';

COMMENT ON COLUMN "patterns"."structure" IS 'Creative DNA / structured pattern representation.';

COMMENT ON COLUMN "patterns"."source_type" IS 'AdsTrace | TikTok Top Ads | internal | other';

COMMENT ON COLUMN "patterns"."provenance" IS 'Where this reference came from.';

COMMENT ON COLUMN "patterns"."performance_prior" IS 'Reference prior only; NOT causal ground truth.';

COMMENT ON TABLE "pattern_embeddings" IS 'Vector representation for similarity retrieval using pgvector.';

COMMENT ON COLUMN "pattern_embeddings"."embedding" IS 'Placeholder. Change to vector(D) after embedding model/dimension is locked.';

COMMENT ON TABLE "pattern_retrievals" IS 'Stores which reference patterns were retrieved and how they ranked.';

COMMENT ON TABLE "intervention_candidates" IS 'Ranked ONE Intervention candidates proposed from current creative context.';

COMMENT ON COLUMN "intervention_candidates"."intervention_type" IS 'Example: move_product_reveal | increase_motion | move_proof';

COMMENT ON COLUMN "intervention_candidates"."status" IS 'candidate | selected | rejected';

COMMENT ON TABLE "evidence_items" IS 'Structured evidence supporting an Intervention Candidate.';

COMMENT ON COLUMN "evidence_items"."evidence_type" IS 'observation | reference | performance_prior | rule';

COMMENT ON TABLE "experiments" IS 'Core controlled experiment: ONE hypothesis + ONE intervention + ONE changed variable.';

COMMENT ON COLUMN "experiments"."status" IS 'draft | generating | ready | invalid | archived';

COMMENT ON TABLE "variants" IS 'Control and Treatment variants, including regeneration/version lineage.';

COMMENT ON COLUMN "variants"."parent_variant_id" IS 'Self-reference used when regenerating the same intervention.';

COMMENT ON COLUMN "variants"."label" IS 'CONTROL | A | B | C';

COMMENT ON COLUMN "variants"."kind" IS 'control | treatment';

COMMENT ON COLUMN "variants"."status" IS 'active | superseded | invalid | generating';

COMMENT ON COLUMN "variants"."change_spec" IS 'Snapshot of changed variable / edit specification.';

COMMENT ON COLUMN "variants"."locked_snapshot" IS 'Snapshot of variables that must remain unchanged.';

COMMENT ON TABLE "variant_validations" IS 'Checks whether Variant changed only the intended variable and preserved locked variables.';

COMMENT ON COLUMN "variant_validations"."status" IS 'pass | warning | fail';

COMMENT ON TABLE "renders" IS 'Each render attempt is recorded independently.';

COMMENT ON COLUMN "renders"."status" IS 'queued | running | ready | failed';

COMMENT ON COLUMN "renders"."render_config" IS 'Video composition, TTS, overlay, transitions, etc.';

COMMENT ON TABLE "exports" IS 'Prepared creative/experiment package. Signed download URL is generated on demand.';

COMMENT ON COLUMN "exports"."kind" IS 'creative_pack | experiment_pack';

COMMENT ON COLUMN "exports"."metadata" IS 'Hypothesis, intervention, changed variable, locked variables, variant IDs, etc.';

COMMENT ON COLUMN "exports"."status" IS 'preparing | ready | failed | expired';

ALTER TABLE "admin_audit_log" ADD FOREIGN KEY ("actor_user_id") REFERENCES "users" ("id") ON DELETE RESTRICT;

ALTER TABLE "admin_audit_log" ADD FOREIGN KEY ("target_user_id") REFERENCES "users" ("id") ON DELETE RESTRICT;

ALTER TABLE "ai_provider_credentials" ADD FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE RESTRICT;

ALTER TABLE "ai_provider_credential_events" ADD FOREIGN KEY ("actor_user_id") REFERENCES "users" ("id") ON DELETE RESTRICT;

ALTER TABLE "projects" ADD FOREIGN KEY ("owner_user_id") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "assets" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "assets" ADD FOREIGN KEY ("uploaded_by") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "jobs" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "ai_runs" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "ai_runs" ADD FOREIGN KEY ("job_id") REFERENCES "jobs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "products" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_sources" ADD FOREIGN KEY ("product_id") REFERENCES "products" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_sources" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_media" ADD FOREIGN KEY ("product_id") REFERENCES "products" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_media" ADD FOREIGN KEY ("asset_id") REFERENCES "assets" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_profile_versions" ADD FOREIGN KEY ("product_id") REFERENCES "products" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_profile_versions" ADD FOREIGN KEY ("ai_run_id") REFERENCES "ai_runs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_profile_versions" ADD FOREIGN KEY ("confirmed_by") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "creative_setup_versions" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "creative_setup_versions" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "creative_angles" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "creative_angles" ADD FOREIGN KEY ("setup_version_id") REFERENCES "creative_setup_versions" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "creative_angles" ADD FOREIGN KEY ("ai_run_id") REFERENCES "ai_runs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "creative_angles" ADD FOREIGN KEY ("selected_by") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "scripts" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "scripts" ADD FOREIGN KEY ("angle_id") REFERENCES "creative_angles" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "scripts" ADD FOREIGN KEY ("parent_script_id") REFERENCES "scripts" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "scripts" ADD FOREIGN KEY ("ai_run_id") REFERENCES "ai_runs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "scripts" ADD FOREIGN KEY ("confirmed_by") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "script_scenes" ADD FOREIGN KEY ("script_id") REFERENCES "scripts" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "pattern_embeddings" ADD FOREIGN KEY ("pattern_id") REFERENCES "patterns" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "pattern_retrievals" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "pattern_retrievals" ADD FOREIGN KEY ("pattern_id") REFERENCES "patterns" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "pattern_retrievals" ADD FOREIGN KEY ("ai_run_id") REFERENCES "ai_runs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "intervention_candidates" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "intervention_candidates" ADD FOREIGN KEY ("control_script_id") REFERENCES "scripts" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "intervention_candidates" ADD FOREIGN KEY ("ai_run_id") REFERENCES "ai_runs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "evidence_items" ADD FOREIGN KEY ("intervention_candidate_id") REFERENCES "intervention_candidates" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "experiments" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "experiments" ADD FOREIGN KEY ("control_script_id") REFERENCES "scripts" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "experiments" ADD FOREIGN KEY ("intervention_candidate_id") REFERENCES "intervention_candidates" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "experiments" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "variants" ADD FOREIGN KEY ("experiment_id") REFERENCES "experiments" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "variants" ADD FOREIGN KEY ("parent_variant_id") REFERENCES "variants" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "variants" ADD FOREIGN KEY ("script_id") REFERENCES "scripts" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "variants" ADD FOREIGN KEY ("ai_run_id") REFERENCES "ai_runs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "variant_validations" ADD FOREIGN KEY ("variant_id") REFERENCES "variants" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "variant_validations" ADD FOREIGN KEY ("ai_run_id") REFERENCES "ai_runs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "renders" ADD FOREIGN KEY ("variant_id") REFERENCES "variants" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "renders" ADD FOREIGN KEY ("job_id") REFERENCES "jobs" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "renders" ADD FOREIGN KEY ("asset_id") REFERENCES "assets" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "renders" ADD FOREIGN KEY ("thumbnail_asset_id") REFERENCES "assets" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "exports" ADD FOREIGN KEY ("project_id") REFERENCES "projects" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "exports" ADD FOREIGN KEY ("experiment_id") REFERENCES "experiments" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "exports" ADD FOREIGN KEY ("asset_id") REFERENCES "assets" ("id") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "exports" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;
