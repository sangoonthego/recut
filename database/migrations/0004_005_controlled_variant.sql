CREATE TABLE "experiments" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "experiments_status_check" CHECK ("experiments"."status" IS NULL OR "experiments"."status" IN ('draft', 'generating', 'ready', 'invalid', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "renders" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "renders_status_check" CHECK ("renders"."status" IS NULL OR "renders"."status" IN ('queued', 'running', 'ready', 'failed')),
	CONSTRAINT "renders_duration_check" CHECK ("renders"."duration_ms" IS NULL OR "renders"."duration_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "variant_validations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"variant_id" uuid NOT NULL,
	"status" varchar(16),
	"changed_variable_valid" boolean NOT NULL,
	"locked_variables_valid" boolean NOT NULL,
	"brand_constraints_valid" boolean NOT NULL,
	"technical_valid" boolean NOT NULL,
	"details" jsonb,
	"ai_run_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "variant_validations_status_check" CHECK ("variant_validations"."status" IS NULL OR "variant_validations"."status" IN ('pass', 'warning', 'fail'))
);
--> statement-breakpoint
CREATE TABLE "variants" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "variants_experiment_label_version_unique" UNIQUE("experiment_id","label","version_no"),
	CONSTRAINT "variants_version_check" CHECK ("variants"."version_no" > 0),
	CONSTRAINT "variants_kind_check" CHECK ("variants"."kind" IS NULL OR "variants"."kind" IN ('control', 'treatment')),
	CONSTRAINT "variants_status_check" CHECK ("variants"."status" IS NULL OR "variants"."status" IN ('active', 'superseded', 'invalid', 'generating'))
);
--> statement-breakpoint
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_control_script_id_scripts_id_fk" FOREIGN KEY ("control_script_id") REFERENCES "public"."scripts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_intervention_candidate_id_intervention_candidates_id_fk" FOREIGN KEY ("intervention_candidate_id") REFERENCES "public"."intervention_candidates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "renders" ADD CONSTRAINT "renders_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "renders" ADD CONSTRAINT "renders_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "renders" ADD CONSTRAINT "renders_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "renders" ADD CONSTRAINT "renders_thumbnail_asset_id_assets_id_fk" FOREIGN KEY ("thumbnail_asset_id") REFERENCES "public"."assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variant_validations" ADD CONSTRAINT "variant_validations_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variant_validations" ADD CONSTRAINT "variant_validations_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_experiment_id_experiments_id_fk" FOREIGN KEY ("experiment_id") REFERENCES "public"."experiments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_parent_variant_id_fk" FOREIGN KEY ("parent_variant_id") REFERENCES "public"."variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "experiments_project_id_idx" ON "experiments" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "renders_variant_id_idx" ON "renders" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "variant_validations_variant_id_idx" ON "variant_validations" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "variants_experiment_id_idx" ON "variants" USING btree ("experiment_id");