CREATE TABLE "control_video_revocations" (
	"script_id" uuid NOT NULL,
	"script_revision" integer NOT NULL,
	"revoked_by" uuid NOT NULL,
	"revoked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "control_video_revocations_pk" PRIMARY KEY("script_id","script_revision"),
	CONSTRAINT "control_video_revocations_revision_check" CHECK ("control_video_revocations"."script_revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "control_video_revocations" ADD CONSTRAINT "control_video_revocations_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "control_video_revocations" ADD CONSTRAINT "control_video_revocations_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_one_active_control_video_project_idx" ON "jobs" USING btree ("project_id") WHERE
    "jobs"."job_type" = 'CONTROL_VIDEO_GENERATION' AND
    ("jobs"."status" IN ('QUEUED', 'RUNNING') OR
      ("jobs"."status" = 'FAILED_FINAL' AND "jobs"."payload"->'attemptState'->>'phase' = 'submitting'))
  ;
