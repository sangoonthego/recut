CREATE TABLE "creative_angles" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"selected_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "creative_angles_status_check" CHECK ("creative_angles"."status" IS NULL OR "creative_angles"."status" IN ('candidate', 'selected', 'rejected')),
	CONSTRAINT "creative_angles_rank_check" CHECK (("creative_angles"."batch_no" IS NULL OR "creative_angles"."batch_no" >= 0) AND ("creative_angles"."rank_no" IS NULL OR "creative_angles"."rank_no" >= 0))
);
--> statement-breakpoint
CREATE TABLE "creative_setup_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "creative_setup_versions_project_version_unique" UNIQUE("project_id","version_no"),
	CONSTRAINT "creative_setup_versions_version_check" CHECK ("creative_setup_versions"."version_no" > 0),
	CONSTRAINT "creative_setup_versions_duration_check" CHECK ("creative_setup_versions"."duration_sec" IS NULL OR "creative_setup_versions"."duration_sec" > 0),
	CONSTRAINT "creative_setup_versions_status_check" CHECK ("creative_setup_versions"."status" IS NULL OR "creative_setup_versions"."status" IN ('draft', 'approved', 'superseded'))
);
--> statement-breakpoint
CREATE TABLE "script_scenes" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "script_scenes_script_sort_unique" UNIQUE("script_id","sort_order"),
	CONSTRAINT "script_scenes_sort_check" CHECK ("script_scenes"."sort_order" >= 0),
	CONSTRAINT "script_scenes_timing_check" CHECK ("script_scenes"."start_ms" >= 0 AND "script_scenes"."end_ms" > "script_scenes"."start_ms")
);
--> statement-breakpoint
CREATE TABLE "scripts" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "scripts_version_check" CHECK ("scripts"."version_no" > 0),
	CONSTRAINT "scripts_role_check" CHECK ("scripts"."role" IS NULL OR "scripts"."role" IN ('control', 'variant')),
	CONSTRAINT "scripts_status_check" CHECK ("scripts"."status" IS NULL OR "scripts"."status" IN ('draft', 'confirmed', 'superseded'))
);
--> statement-breakpoint
ALTER TABLE "creative_angles" ADD CONSTRAINT "creative_angles_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creative_angles" ADD CONSTRAINT "creative_angles_setup_version_id_creative_setup_versions_id_fk" FOREIGN KEY ("setup_version_id") REFERENCES "public"."creative_setup_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creative_angles" ADD CONSTRAINT "creative_angles_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creative_angles" ADD CONSTRAINT "creative_angles_selected_by_users_id_fk" FOREIGN KEY ("selected_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creative_setup_versions" ADD CONSTRAINT "creative_setup_versions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creative_setup_versions" ADD CONSTRAINT "creative_setup_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_scenes" ADD CONSTRAINT "script_scenes_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_angle_id_creative_angles_id_fk" FOREIGN KEY ("angle_id") REFERENCES "public"."creative_angles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_parent_script_id_fk" FOREIGN KEY ("parent_script_id") REFERENCES "public"."scripts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "creative_angles_project_id_idx" ON "creative_angles" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "scripts_project_id_idx" ON "scripts" USING btree ("project_id");