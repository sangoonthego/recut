CREATE TABLE "product_media" (
	"id" uuid PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"role" varchar(32),
	"sort_order" integer DEFAULT 0,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_media_product_asset_unique" UNIQUE("product_id","asset_id"),
	CONSTRAINT "product_media_role_check" CHECK ("product_media"."role" IS NULL OR "product_media"."role" IN ('hero', 'gallery', 'demo', 'extra_upload')),
	CONSTRAINT "product_media_sort_order_check" CHECK ("product_media"."sort_order" IS NULL OR "product_media"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "product_profile_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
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
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_profile_versions_product_version_unique" UNIQUE("product_id","version_no"),
	CONSTRAINT "product_profile_versions_version_check" CHECK ("product_profile_versions"."version_no" > 0),
	CONSTRAINT "product_profile_versions_status_check" CHECK ("product_profile_versions"."status" IS NULL OR "product_profile_versions"."status" IN ('draft', 'approved', 'superseded'))
);
--> statement-breakpoint
CREATE TABLE "product_sources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"source_type" varchar(24),
	"source_url" text,
	"raw_payload" jsonb,
	"scrape_status" varchar(24),
	"created_by" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_sources_source_type_check" CHECK ("product_sources"."source_type" IS NULL OR "product_sources"."source_type" IN ('url', 'manual', 'upload'))
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"name" varchar(255),
	"brand" varchar(255),
	"category" varchar(64),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "products_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_profile_versions" ADD CONSTRAINT "product_profile_versions_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_profile_versions" ADD CONSTRAINT "product_profile_versions_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_profile_versions" ADD CONSTRAINT "product_profile_versions_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sources" ADD CONSTRAINT "product_sources_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sources" ADD CONSTRAINT "product_sources_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_sources_product_id_idx" ON "product_sources" USING btree ("product_id");