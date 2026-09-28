CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE TABLE "evidence_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"intervention_candidate_id" uuid NOT NULL,
	"evidence_type" varchar(32),
	"content" text NOT NULL,
	"source_type" varchar(32),
	"source_ref" text,
	"weight" numeric(5, 4),
	"metadata" jsonb,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "evidence_items_type_check" CHECK ("evidence_items"."evidence_type" IS NULL OR "evidence_items"."evidence_type" IN ('observation', 'reference', 'performance_prior', 'rule')),
	CONSTRAINT "evidence_items_weight_check" CHECK ("evidence_items"."weight" IS NULL OR ("evidence_items"."weight" >= 0 AND "evidence_items"."weight" <= 1))
);
--> statement-breakpoint
CREATE TABLE "intervention_candidates" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"confidence" numeric(5, 4),
	"status" varchar(24),
	"ai_run_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "intervention_candidates_rank_check" CHECK (("intervention_candidates"."batch_no" IS NULL OR "intervention_candidates"."batch_no" >= 0) AND ("intervention_candidates"."rank_no" IS NULL OR "intervention_candidates"."rank_no" >= 0)),
	CONSTRAINT "intervention_candidates_confidence_check" CHECK ("intervention_candidates"."confidence" IS NULL OR ("intervention_candidates"."confidence" >= 0 AND "intervention_candidates"."confidence" <= 1)),
	CONSTRAINT "intervention_candidates_status_check" CHECK ("intervention_candidates"."status" IS NULL OR "intervention_candidates"."status" IN ('candidate', 'selected', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "pattern_embeddings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"pattern_id" uuid NOT NULL,
	"embedding" vector,
	"embedding_model" varchar(128) NOT NULL,
	"model_version" varchar(128),
	"embedding_dim" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pattern_embeddings_dimension_check" CHECK ("pattern_embeddings"."embedding_dim" > 0 AND ("pattern_embeddings"."embedding" IS NULL OR vector_dims("pattern_embeddings"."embedding") = "pattern_embeddings"."embedding_dim"))
);
--> statement-breakpoint
CREATE TABLE "pattern_retrievals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"pattern_id" uuid NOT NULL,
	"ai_run_id" uuid,
	"query_context" jsonb,
	"similarity_score" numeric(8, 6),
	"rerank_score" numeric(8, 6),
	"rank_no" integer NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pattern_retrievals_rank_check" CHECK ("pattern_retrievals"."rank_no" > 0),
	CONSTRAINT "pattern_retrievals_similarity_check" CHECK ("pattern_retrievals"."similarity_score" IS NULL OR ("pattern_retrievals"."similarity_score" >= 0 AND "pattern_retrievals"."similarity_score" <= 1)),
	CONSTRAINT "pattern_retrievals_rerank_check" CHECK ("pattern_retrievals"."rerank_score" IS NULL OR ("pattern_retrievals"."rerank_score" >= 0 AND "pattern_retrievals"."rerank_score" <= 1))
);
--> statement-breakpoint
CREATE TABLE "patterns" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "evidence_items" ADD CONSTRAINT "evidence_items_intervention_candidate_id_intervention_candidates_id_fk" FOREIGN KEY ("intervention_candidate_id") REFERENCES "public"."intervention_candidates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intervention_candidates" ADD CONSTRAINT "intervention_candidates_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intervention_candidates" ADD CONSTRAINT "intervention_candidates_control_script_id_scripts_id_fk" FOREIGN KEY ("control_script_id") REFERENCES "public"."scripts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intervention_candidates" ADD CONSTRAINT "intervention_candidates_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pattern_embeddings" ADD CONSTRAINT "pattern_embeddings_pattern_id_patterns_id_fk" FOREIGN KEY ("pattern_id") REFERENCES "public"."patterns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pattern_retrievals" ADD CONSTRAINT "pattern_retrievals_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pattern_retrievals" ADD CONSTRAINT "pattern_retrievals_pattern_id_patterns_id_fk" FOREIGN KEY ("pattern_id") REFERENCES "public"."patterns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pattern_retrievals" ADD CONSTRAINT "pattern_retrievals_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evidence_items_intervention_candidate_id_idx" ON "evidence_items" USING btree ("intervention_candidate_id");--> statement-breakpoint
CREATE INDEX "intervention_candidates_project_id_idx" ON "intervention_candidates" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "pattern_embeddings_pattern_id_idx" ON "pattern_embeddings" USING btree ("pattern_id");--> statement-breakpoint
CREATE INDEX "pattern_retrievals_project_id_idx" ON "pattern_retrievals" USING btree ("project_id");
