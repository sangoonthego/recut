CREATE TABLE "design_campaigns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"state" varchar(16) NOT NULL,
	"title" varchar(120) NOT NULL,
	"reference_ids" jsonb NOT NULL,
	"primary_media_id" uuid,
	"settings" jsonb NOT NULL,
	"approved_profile_id" uuid,
	"approved_visual_profile_id" uuid,
	"identity_digest" char(64) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_campaigns_project_id_unique" UNIQUE("project_id"),
	CONSTRAINT "design_campaigns_revision_check" CHECK ("design_campaigns"."revision" >= 1),
	CONSTRAINT "design_campaigns_state_check" CHECK ("design_campaigns"."state" IN ('DRAFT', 'READY')),
	CONSTRAINT "design_campaigns_title_check" CHECK (char_length("design_campaigns"."title") BETWEEN 1 AND 120),
	CONSTRAINT "design_campaigns_reference_ids_check" CHECK (jsonb_typeof("design_campaigns"."reference_ids") = 'array' AND jsonb_array_length("design_campaigns"."reference_ids") <= 10),
	CONSTRAINT "design_campaigns_settings_check" CHECK (jsonb_typeof("design_campaigns"."settings") = 'object'),
	CONSTRAINT "design_campaigns_identity_digest_check" CHECK ("design_campaigns"."identity_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_campaigns_approval_pair_check" CHECK (("design_campaigns"."approved_profile_id" IS NULL) = ("design_campaigns"."approved_visual_profile_id" IS NULL)),
	CONSTRAINT "design_campaigns_ready_requires_approval_check" CHECK ("design_campaigns"."state" <> 'READY' OR ("design_campaigns"."approved_profile_id" IS NOT NULL AND "design_campaigns"."approved_visual_profile_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "design_analyses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"source_draft_revision" integer NOT NULL,
	"identity_digest" char(64) NOT NULL,
	"facts_json" jsonb NOT NULL,
	"private_references_json" jsonb NOT NULL,
	"missing_fields_json" jsonb NOT NULL,
	"invocation_evidence_json" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_analyses_source_draft_revision_check" CHECK ("design_analyses"."source_draft_revision" >= 1),
	CONSTRAINT "design_analyses_identity_digest_check" CHECK ("design_analyses"."identity_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_analyses_facts_json_check" CHECK (jsonb_typeof("design_analyses"."facts_json") = 'array'),
	CONSTRAINT "design_analyses_private_references_json_check" CHECK (jsonb_typeof("design_analyses"."private_references_json") = 'array'),
	CONSTRAINT "design_analyses_missing_fields_json_check" CHECK (jsonb_typeof("design_analyses"."missing_fields_json") = 'array'),
	CONSTRAINT "design_analyses_invocation_evidence_json_check" CHECK (jsonb_typeof("design_analyses"."invocation_evidence_json") = 'object')
);
--> statement-breakpoint
CREATE TABLE "design_visual_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"analysis_id" uuid NOT NULL,
	"product_profile_version_id" uuid NOT NULL,
	"decisions_json" jsonb NOT NULL,
	"visual_facts_json" jsonb NOT NULL,
	"approved_facts_json" jsonb NOT NULL,
	"confirmed_by" uuid NOT NULL,
	"confirmed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_visual_profiles_profile_version_unique" UNIQUE("product_profile_version_id"),
	CONSTRAINT "design_visual_profiles_decisions_json_check" CHECK (jsonb_typeof("design_visual_profiles"."decisions_json") = 'array'),
	CONSTRAINT "design_visual_profiles_visual_facts_json_check" CHECK (jsonb_typeof("design_visual_profiles"."visual_facts_json") = 'array'),
	CONSTRAINT "design_visual_profiles_approved_facts_json_check" CHECK (jsonb_typeof("design_visual_profiles"."approved_facts_json") = 'array')
);
--> statement-breakpoint
CREATE TABLE "design_pinned_references" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scope_kind" varchar(16) NOT NULL,
	"scope_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"media_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"source_sha256" char(64) NOT NULL,
	"derivative_sha256" char(64) NOT NULL,
	"mime_type" varchar(32) NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"size_bytes" integer NOT NULL,
	"is_primary" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_pinned_references_scope_ordinal_unique" UNIQUE("scope_kind","scope_id","ordinal"),
	CONSTRAINT "design_pinned_references_scope_kind_check" CHECK ("design_pinned_references"."scope_kind" IN ('ANALYSIS', 'GENERATION')),
	CONSTRAINT "design_pinned_references_ordinal_check" CHECK ("design_pinned_references"."ordinal" BETWEEN 1 AND 10),
	CONSTRAINT "design_pinned_references_source_sha256_check" CHECK ("design_pinned_references"."source_sha256" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_pinned_references_derivative_sha256_check" CHECK ("design_pinned_references"."derivative_sha256" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_pinned_references_mime_type_check" CHECK ("design_pinned_references"."mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "design_pinned_references_width_check" CHECK ("design_pinned_references"."width" BETWEEN 1 AND 1536),
	CONSTRAINT "design_pinned_references_height_check" CHECK ("design_pinned_references"."height" BETWEEN 1 AND 1536),
	CONSTRAINT "design_pinned_references_size_bytes_check" CHECK ("design_pinned_references"."size_bytes" BETWEEN 1 AND 2097152)
);
--> statement-breakpoint
CREATE TABLE "design_generations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"generation_no" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"title" varchar(120) NOT NULL,
	"settings_json" jsonb NOT NULL,
	"frozen_context_json" jsonb NOT NULL,
	"snapshot_digest" char(64) NOT NULL,
	"plan_json" jsonb,
	"plan_digest" char(64),
	"eligibility_digest" char(64) NOT NULL,
	"accepted_fallbacks_json" jsonb NOT NULL,
	"initial_outcome" varchar(32),
	"content_status" varchar(32) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_generations_campaign_no_unique" UNIQUE("campaign_id","generation_no"),
	CONSTRAINT "design_generations_generation_no_check" CHECK ("design_generations"."generation_no" >= 1),
	CONSTRAINT "design_generations_revision_check" CHECK ("design_generations"."revision" >= 1),
	CONSTRAINT "design_generations_title_check" CHECK (char_length("design_generations"."title") BETWEEN 1 AND 120),
	CONSTRAINT "design_generations_settings_json_check" CHECK (jsonb_typeof("design_generations"."settings_json") = 'object'),
	CONSTRAINT "design_generations_frozen_context_json_check" CHECK (jsonb_typeof("design_generations"."frozen_context_json") = 'object'),
	CONSTRAINT "design_generations_snapshot_digest_check" CHECK ("design_generations"."snapshot_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_generations_plan_json_check" CHECK ("design_generations"."plan_json" IS NULL OR jsonb_typeof("design_generations"."plan_json") = 'object'),
	CONSTRAINT "design_generations_plan_digest_check" CHECK ("design_generations"."plan_digest" IS NULL OR "design_generations"."plan_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_generations_plan_pair_check" CHECK (("design_generations"."plan_json" IS NULL) = ("design_generations"."plan_digest" IS NULL)),
	CONSTRAINT "design_generations_eligibility_digest_check" CHECK ("design_generations"."eligibility_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_generations_accepted_fallbacks_json_check" CHECK (jsonb_typeof("design_generations"."accepted_fallbacks_json") = 'array'),
	CONSTRAINT "design_generations_initial_outcome_check" CHECK ("design_generations"."initial_outcome" IS NULL OR "design_generations"."initial_outcome" IN ('COMPLETED', 'PARTIALLY_COMPLETED', 'REVIEW_REQUIRED', 'FAILED', 'CANCELLED')),
	CONSTRAINT "design_generations_content_status_check" CHECK ("design_generations"."content_status" IN ('DISABLED', 'QUEUED', 'RUNNING', 'READY', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'))
);
--> statement-breakpoint
CREATE TABLE "design_asset_slots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"generation_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"requested_role" varchar(32) NOT NULL,
	"effective_role" varchar(32) NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"job_state" varchar(32) NOT NULL,
	"current_version_id" uuid,
	"candidate_version_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_asset_slots_generation_ordinal_unique" UNIQUE("generation_id","ordinal"),
	CONSTRAINT "design_asset_slots_generation_role_unique" UNIQUE("generation_id","requested_role"),
	CONSTRAINT "design_asset_slots_ordinal_check" CHECK ("design_asset_slots"."ordinal" BETWEEN 1 AND 5),
	CONSTRAINT "design_asset_slots_requested_role_check" CHECK ("design_asset_slots"."requested_role" IN ('hero', 'packaging', 'lifestyle', 'artistic', 'texture')),
	CONSTRAINT "design_asset_slots_effective_role_check" CHECK ("design_asset_slots"."effective_role" IN ('hero', 'packaging', 'lifestyle', 'artistic', 'texture', 'alternate-hero')),
	CONSTRAINT "design_asset_slots_role_pair_check" CHECK (("design_asset_slots"."requested_role" = "design_asset_slots"."effective_role") OR ("design_asset_slots"."requested_role" = 'packaging' AND "design_asset_slots"."effective_role" = 'alternate-hero')),
	CONSTRAINT "design_asset_slots_revision_check" CHECK ("design_asset_slots"."revision" >= 1),
	CONSTRAINT "design_asset_slots_job_state_check" CHECK ("design_asset_slots"."job_state" IN ('QUEUED', 'RUNNING', 'VERIFYING', 'READY', 'REVIEW_REQUIRED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'))
);
--> statement-breakpoint
CREATE TABLE "design_jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"generation_id" uuid,
	"slot_id" uuid,
	"operation" varchar(32) NOT NULL,
	"state" varchar(32) NOT NULL,
	"stage" varchar(32),
	"attempt" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"simulated" boolean DEFAULT false NOT NULL,
	"lease_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"next_run_at" timestamp with time zone,
	"result_analysis_id" uuid,
	"result_version_id" uuid,
	"error_code" varchar(64),
	"error_message" text,
	"error_retryable" boolean,
	"request_id" varchar(128),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "design_jobs_operation_check" CHECK ("design_jobs"."operation" IN ('ANALYSIS', 'CAMPAIGN', 'ASSET_REGEN', 'CONTENT_REGEN')),
	CONSTRAINT "design_jobs_state_check" CHECK ("design_jobs"."state" IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCEL_PENDING', 'CANCELLED')),
	CONSTRAINT "design_jobs_stage_check" CHECK ("design_jobs"."stage" IS NULL OR "design_jobs"."stage" IN ('ANALYZING', 'PLANNING', 'COMPILING', 'GENERATING', 'VERIFYING', 'WRITING')),
	CONSTRAINT "design_jobs_stage_state_check" CHECK ("design_jobs"."state" NOT IN ('QUEUED', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED') OR "design_jobs"."stage" IS NULL),
	CONSTRAINT "design_jobs_generation_scope_check" CHECK (("design_jobs"."operation" = 'ANALYSIS') = ("design_jobs"."generation_id" IS NULL)),
	CONSTRAINT "design_jobs_slot_scope_check" CHECK (("design_jobs"."operation" = 'ASSET_REGEN') = ("design_jobs"."slot_id" IS NOT NULL)),
	CONSTRAINT "design_jobs_attempt_check" CHECK ("design_jobs"."attempt" >= 0 AND "design_jobs"."max_attempts" > 0 AND "design_jobs"."attempt" <= "design_jobs"."max_attempts"),
	CONSTRAINT "design_jobs_revision_check" CHECK ("design_jobs"."revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "design_asset_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slot_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"attempt_no" integer NOT NULL,
	"state" varchar(32) NOT NULL,
	"spec_digest" char(64),
	"request_digest" char(64),
	"compiled_spec_json" jsonb,
	"worker_epoch" varchar(128),
	"worker_remote_id" varchar(128),
	"staged_refs_json" jsonb,
	"receipt_expires_at" timestamp with time zone,
	"download_expires_at" timestamp with time zone,
	"lease_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"provenance_json" jsonb,
	"error_code" varchar(64),
	"error_retryable" boolean,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_asset_attempts_slot_attempt_unique" UNIQUE("slot_id","attempt_no"),
	CONSTRAINT "design_asset_attempts_attempt_no_check" CHECK ("design_asset_attempts"."attempt_no" >= 1),
	CONSTRAINT "design_asset_attempts_state_check" CHECK ("design_asset_attempts"."state" IN ('QUEUED', 'STAGING', 'SUBMITTING', 'RUNNING', 'VERIFYING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED', 'OUTCOME_UNKNOWN')),
	CONSTRAINT "design_asset_attempts_spec_digest_check" CHECK ("design_asset_attempts"."spec_digest" IS NULL OR "design_asset_attempts"."spec_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_asset_attempts_request_digest_check" CHECK ("design_asset_attempts"."request_digest" IS NULL OR "design_asset_attempts"."request_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_asset_attempts_compiled_spec_json_check" CHECK ("design_asset_attempts"."compiled_spec_json" IS NULL OR jsonb_typeof("design_asset_attempts"."compiled_spec_json") = 'object'),
	CONSTRAINT "design_asset_attempts_staged_refs_json_check" CHECK ("design_asset_attempts"."staged_refs_json" IS NULL OR jsonb_typeof("design_asset_attempts"."staged_refs_json") = 'array'),
	CONSTRAINT "design_asset_attempts_provenance_json_check" CHECK ("design_asset_attempts"."provenance_json" IS NULL OR jsonb_typeof("design_asset_attempts"."provenance_json") = 'object')
);
--> statement-breakpoint
CREATE TABLE "design_asset_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slot_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"output_kind" varchar(16) DEFAULT 'IMAGE' NOT NULL,
	"artifact_asset_id" uuid NOT NULL,
	"thumbnail_asset_id" uuid,
	"review_state" varchar(16) DEFAULT 'PENDING' NOT NULL,
	"export_eligible" boolean DEFAULT false NOT NULL,
	"provenance_json" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_asset_versions_slot_version_unique" UNIQUE("slot_id","version"),
	CONSTRAINT "design_asset_versions_attempt_kind_unique" UNIQUE("attempt_id","output_kind"),
	CONSTRAINT "design_asset_versions_version_check" CHECK ("design_asset_versions"."version" >= 1),
	CONSTRAINT "design_asset_versions_output_kind_check" CHECK ("design_asset_versions"."output_kind" IN ('IMAGE', 'THUMBNAIL')),
	CONSTRAINT "design_asset_versions_review_state_check" CHECK ("design_asset_versions"."review_state" IN ('PENDING', 'APPROVED', 'REJECTED')),
	CONSTRAINT "design_asset_versions_export_eligible_check" CHECK (NOT "design_asset_versions"."export_eligible" OR "design_asset_versions"."review_state" = 'APPROVED'),
	CONSTRAINT "design_asset_versions_provenance_json_check" CHECK (jsonb_typeof("design_asset_versions"."provenance_json") = 'object')
);
--> statement-breakpoint
CREATE TABLE "design_review_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slot_id" uuid NOT NULL,
	"asset_version_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"decision" varchar(16) NOT NULL,
	"slot_revision_before" integer NOT NULL,
	"slot_revision_after" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_review_events_decision_check" CHECK ("design_review_events"."decision" IN ('APPROVE', 'REJECT')),
	CONSTRAINT "design_review_events_revision_check" CHECK ("design_review_events"."slot_revision_before" >= 1 AND "design_review_events"."slot_revision_after" > "design_review_events"."slot_revision_before")
);
--> statement-breakpoint
CREATE TABLE "design_content_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"generation_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"source" varchar(16) NOT NULL,
	"locale" varchar(16) NOT NULL,
	"platform" varchar(32) NOT NULL,
	"objective" varchar(32) NOT NULL,
	"headline" varchar(120) NOT NULL,
	"caption" varchar(2200) NOT NULL,
	"cta" varchar(160) NOT NULL,
	"hashtags_json" jsonb NOT NULL,
	"fact_ids_json" jsonb NOT NULL,
	"prompt_digest" char(64),
	"invocation_evidence_json" jsonb,
	"created_by" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_content_versions_generation_version_unique" UNIQUE("generation_id","version"),
	CONSTRAINT "design_content_versions_version_check" CHECK ("design_content_versions"."version" >= 1),
	CONSTRAINT "design_content_versions_source_check" CHECK ("design_content_versions"."source" IN ('MODEL', 'USER')),
	CONSTRAINT "design_content_versions_locale_check" CHECK ("design_content_versions"."locale" = 'vi-VN'),
	CONSTRAINT "design_content_versions_platform_check" CHECK ("design_content_versions"."platform" = 'instagram'),
	CONSTRAINT "design_content_versions_objective_check" CHECK ("design_content_versions"."objective" IN ('awareness', 'consideration')),
	CONSTRAINT "design_content_versions_headline_check" CHECK (char_length("design_content_versions"."headline") BETWEEN 1 AND 120),
	CONSTRAINT "design_content_versions_caption_check" CHECK (char_length("design_content_versions"."caption") BETWEEN 1 AND 2200),
	CONSTRAINT "design_content_versions_cta_check" CHECK (char_length("design_content_versions"."cta") BETWEEN 1 AND 160),
	CONSTRAINT "design_content_versions_hashtags_json_check" CHECK (jsonb_typeof("design_content_versions"."hashtags_json") = 'array' AND jsonb_array_length("design_content_versions"."hashtags_json") <= 15),
	CONSTRAINT "design_content_versions_fact_ids_json_check" CHECK (jsonb_typeof("design_content_versions"."fact_ids_json") = 'array' AND jsonb_array_length("design_content_versions"."fact_ids_json") <= 24),
	CONSTRAINT "design_content_versions_prompt_digest_check" CHECK ("design_content_versions"."prompt_digest" IS NULL OR "design_content_versions"."prompt_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_content_versions_evidence_json_check" CHECK ("design_content_versions"."invocation_evidence_json" IS NULL OR jsonb_typeof("design_content_versions"."invocation_evidence_json") = 'object'),
	CONSTRAINT "design_content_versions_source_fields_check" CHECK (("design_content_versions"."source" = 'MODEL' AND "design_content_versions"."invocation_evidence_json" IS NOT NULL) OR ("design_content_versions"."source" = 'USER' AND "design_content_versions"."created_by" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "design_idempotency_keys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"operation" varchar(64) NOT NULL,
	"target_id" uuid NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"request_digest" char(64) NOT NULL,
	"response_status" integer NOT NULL,
	"response_body" jsonb NOT NULL,
	"location_header" varchar(256),
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "design_idempotency_keys_scope_unique" UNIQUE("owner_user_id","operation","target_id","idempotency_key"),
	CONSTRAINT "design_idempotency_keys_operation_check" CHECK (char_length("design_idempotency_keys"."operation") BETWEEN 1 AND 64),
	CONSTRAINT "design_idempotency_keys_key_check" CHECK ("design_idempotency_keys"."idempotency_key" ~ '^[A-Za-z0-9_-]{1,128}$'),
	CONSTRAINT "design_idempotency_keys_digest_check" CHECK ("design_idempotency_keys"."request_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "design_idempotency_keys_status_check" CHECK ("design_idempotency_keys"."response_status" >= 200 AND "design_idempotency_keys"."response_status" < 600)
);
--> statement-breakpoint
ALTER TABLE "design_campaigns" ADD CONSTRAINT "design_campaigns_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_campaigns" ADD CONSTRAINT "design_campaigns_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_campaigns" ADD CONSTRAINT "design_campaigns_primary_media_id_product_media_id_fk" FOREIGN KEY ("primary_media_id") REFERENCES "public"."product_media"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_campaigns" ADD CONSTRAINT "design_campaigns_approved_profile_id_product_profile_versions_id_fk" FOREIGN KEY ("approved_profile_id") REFERENCES "public"."product_profile_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_campaigns" ADD CONSTRAINT "design_campaigns_approved_visual_profile_id_design_visual_profiles_id_fk" FOREIGN KEY ("approved_visual_profile_id") REFERENCES "public"."design_visual_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_analyses" ADD CONSTRAINT "design_analyses_campaign_id_design_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."design_campaigns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_visual_profiles" ADD CONSTRAINT "design_visual_profiles_campaign_id_design_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."design_campaigns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_visual_profiles" ADD CONSTRAINT "design_visual_profiles_analysis_id_design_analyses_id_fk" FOREIGN KEY ("analysis_id") REFERENCES "public"."design_analyses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_visual_profiles" ADD CONSTRAINT "design_visual_profiles_product_profile_version_id_product_profile_versions_id_fk" FOREIGN KEY ("product_profile_version_id") REFERENCES "public"."product_profile_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_visual_profiles" ADD CONSTRAINT "design_visual_profiles_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_pinned_references" ADD CONSTRAINT "design_pinned_references_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_generations" ADD CONSTRAINT "design_generations_campaign_id_design_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."design_campaigns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_slots" ADD CONSTRAINT "design_asset_slots_generation_id_design_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."design_generations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_slots" ADD CONSTRAINT "design_asset_slots_current_version_id_design_asset_versions_id_fk" FOREIGN KEY ("current_version_id") REFERENCES "public"."design_asset_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_slots" ADD CONSTRAINT "design_asset_slots_candidate_version_id_design_asset_versions_id_fk" FOREIGN KEY ("candidate_version_id") REFERENCES "public"."design_asset_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_jobs" ADD CONSTRAINT "design_jobs_campaign_id_design_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."design_campaigns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_jobs" ADD CONSTRAINT "design_jobs_generation_id_design_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."design_generations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_jobs" ADD CONSTRAINT "design_jobs_slot_id_design_asset_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."design_asset_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_jobs" ADD CONSTRAINT "design_jobs_result_analysis_id_design_analyses_id_fk" FOREIGN KEY ("result_analysis_id") REFERENCES "public"."design_analyses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_attempts" ADD CONSTRAINT "design_asset_attempts_slot_id_design_asset_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."design_asset_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_attempts" ADD CONSTRAINT "design_asset_attempts_job_id_design_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."design_jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_versions" ADD CONSTRAINT "design_asset_versions_slot_id_design_asset_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."design_asset_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_versions" ADD CONSTRAINT "design_asset_versions_attempt_id_design_asset_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."design_asset_attempts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_versions" ADD CONSTRAINT "design_asset_versions_artifact_asset_id_assets_id_fk" FOREIGN KEY ("artifact_asset_id") REFERENCES "public"."assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_asset_versions" ADD CONSTRAINT "design_asset_versions_thumbnail_asset_id_assets_id_fk" FOREIGN KEY ("thumbnail_asset_id") REFERENCES "public"."assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_review_events" ADD CONSTRAINT "design_review_events_slot_id_design_asset_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."design_asset_slots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_review_events" ADD CONSTRAINT "design_review_events_asset_version_id_design_asset_versions_id_fk" FOREIGN KEY ("asset_version_id") REFERENCES "public"."design_asset_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_review_events" ADD CONSTRAINT "design_review_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_content_versions" ADD CONSTRAINT "design_content_versions_generation_id_design_generations_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."design_generations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_content_versions" ADD CONSTRAINT "design_content_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_idempotency_keys" ADD CONSTRAINT "design_idempotency_keys_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "design_campaigns_product_id_idx" ON "design_campaigns" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "design_analyses_campaign_created_idx" ON "design_analyses" USING btree ("campaign_id","created_at" DESC);--> statement-breakpoint
CREATE INDEX "design_visual_profiles_campaign_confirmed_idx" ON "design_visual_profiles" USING btree ("campaign_id","confirmed_at" DESC);--> statement-breakpoint
CREATE INDEX "design_pinned_references_scope_idx" ON "design_pinned_references" USING btree ("scope_kind","scope_id");--> statement-breakpoint
CREATE INDEX "design_pinned_references_asset_id_idx" ON "design_pinned_references" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "design_generations_campaign_no_idx" ON "design_generations" USING btree ("campaign_id","generation_no" DESC);--> statement-breakpoint
CREATE INDEX "design_jobs_campaign_created_idx" ON "design_jobs" USING btree ("campaign_id","created_at" DESC);--> statement-breakpoint
CREATE INDEX "design_jobs_poll_due_idx" ON "design_jobs" USING btree ("state","next_run_at","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "design_jobs_one_active_analysis_idx" ON "design_jobs" USING btree ("campaign_id") WHERE "design_jobs"."operation" = 'ANALYSIS' AND "design_jobs"."state" IN ('QUEUED', 'RUNNING', 'CANCEL_PENDING');--> statement-breakpoint
CREATE UNIQUE INDEX "design_jobs_one_active_campaign_idx" ON "design_jobs" USING btree ("campaign_id") WHERE "design_jobs"."operation" = 'CAMPAIGN' AND "design_jobs"."state" IN ('QUEUED', 'RUNNING', 'CANCEL_PENDING');--> statement-breakpoint
CREATE UNIQUE INDEX "design_jobs_one_active_asset_regen_idx" ON "design_jobs" USING btree ("slot_id") WHERE "design_jobs"."operation" = 'ASSET_REGEN' AND "design_jobs"."state" IN ('QUEUED', 'RUNNING', 'CANCEL_PENDING');--> statement-breakpoint
CREATE UNIQUE INDEX "design_jobs_one_active_content_regen_idx" ON "design_jobs" USING btree ("generation_id") WHERE "design_jobs"."operation" = 'CONTENT_REGEN' AND "design_jobs"."state" IN ('QUEUED', 'RUNNING', 'CANCEL_PENDING');--> statement-breakpoint
CREATE INDEX "design_asset_attempts_job_created_idx" ON "design_asset_attempts" USING btree ("job_id","created_at");--> statement-breakpoint
CREATE INDEX "design_asset_attempts_state_lease_idx" ON "design_asset_attempts" USING btree ("state","lease_expires_at");--> statement-breakpoint
CREATE INDEX "design_asset_versions_artifact_asset_idx" ON "design_asset_versions" USING btree ("artifact_asset_id");--> statement-breakpoint
CREATE INDEX "design_asset_versions_thumbnail_asset_idx" ON "design_asset_versions" USING btree ("thumbnail_asset_id");--> statement-breakpoint
CREATE INDEX "design_review_events_version_created_idx" ON "design_review_events" USING btree ("asset_version_id","created_at");--> statement-breakpoint
CREATE INDEX "design_review_events_slot_created_idx" ON "design_review_events" USING btree ("slot_id","created_at");
