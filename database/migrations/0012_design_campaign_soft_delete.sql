ALTER TABLE "design_campaigns" ADD COLUMN "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "design_campaigns" ADD COLUMN "deleted_by" uuid;
--> statement-breakpoint
ALTER TABLE "design_campaigns" ADD CONSTRAINT "design_campaigns_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "design_campaigns" ADD CONSTRAINT "design_campaigns_deleted_pair_check" CHECK (("design_campaigns"."deleted_at" IS NULL) = ("design_campaigns"."deleted_by" IS NULL));
--> statement-breakpoint
CREATE INDEX "design_campaigns_deleted_at_idx" ON "design_campaigns" USING btree ("deleted_at");

