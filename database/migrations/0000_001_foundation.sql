CREATE TABLE "ai_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "ai_runs_status_check" CHECK ("ai_runs"."status" IS NULL OR "ai_runs"."status" IN ('running', 'succeeded', 'failed')),
	CONSTRAINT "ai_runs_latency_ms_check" CHECK ("ai_runs"."latency_ms" IS NULL OR "ai_runs"."latency_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "assets_asset_type_check" CHECK ("assets"."asset_type" IS NULL OR "assets"."asset_type" IN ('image', 'video', 'audio', 'thumbnail', 'json', 'export')),
	CONSTRAINT "assets_storage_provider_check" CHECK ("assets"."storage_provider" IS NULL OR "assets"."storage_provider" IN ('s3', 'gdrive', 'local', 'other')),
	CONSTRAINT "assets_status_check" CHECK ("assets"."status" IS NULL OR "assets"."status" IN ('pending', 'ready', 'failed', 'deleted')),
	CONSTRAINT "assets_size_bytes_check" CHECK ("assets"."size_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "jobs_project_type_idempotency_unique" UNIQUE("project_id","job_type","idempotency_key"),
	CONSTRAINT "jobs_status_check" CHECK ("jobs"."status" IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED')),
	CONSTRAINT "jobs_stage_check" CHECK ("jobs"."stage" IS NULL OR "jobs"."stage" IN ('ANALYZING', 'PLANNING', 'GENERATING', 'VALIDATING', 'RENDERING')),
	CONSTRAINT "jobs_attempt_check" CHECK ("jobs"."attempt" >= 0 AND "jobs"."max_attempts" > 0 AND "jobs"."attempt" <= "jobs"."max_attempts")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text,
	"status" varchar(32),
	"current_stage" varchar(32),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "projects_owner_idempotency_unique" UNIQUE("owner_user_id","idempotency_key"),
	CONSTRAINT "projects_status_check" CHECK ("projects"."status" IS NULL OR "projects"."status" IN ('DRAFT', 'PRODUCT_READY', 'PROFILE_CONFIRMED', 'SETUP_READY', 'ANGLE_SELECTED', 'SCRIPT_CONFIRMED', 'VARIANTS_READY', 'RENDERED', 'EXPORTED', 'FAILED', 'ARCHIVED')),
	CONSTRAINT "projects_current_stage_check" CHECK ("projects"."current_stage" IS NULL OR "projects"."current_stage" IN ('1', '2', '3', '4', '5', '6', '7'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" varchar(255) NOT NULL,
	"full_name" varchar(255),
	"role" varchar(32),
	"avatar_url" text,
	"status" varchar(24),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_role_check" CHECK ("users"."role" IS NULL OR "users"."role" IN ('marketer', 'reviewer', 'admin')),
	CONSTRAINT "users_status_check" CHECK ("users"."status" IS NULL OR "users"."status" IN ('active', 'disabled'))
);
--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_runs_project_id_idx" ON "ai_runs" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "ai_runs_capability_created_at_idx" ON "ai_runs" USING btree ("capability","created_at");--> statement-breakpoint
CREATE INDEX "assets_project_id_idx" ON "assets" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "jobs_project_status_idx" ON "jobs" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "jobs_status_created_at_idx" ON "jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "projects_owner_user_id_idx" ON "projects" USING btree ("owner_user_id");