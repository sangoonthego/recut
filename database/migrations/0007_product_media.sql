ALTER TABLE "product_media" ADD COLUMN "idempotency_key" varchar(128);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "price_amount" bigint;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "price_currency" char(3);--> statement-breakpoint
CREATE UNIQUE INDEX "product_media_one_hero_per_product_idx" ON "product_media" USING btree ("product_id") WHERE "product_media"."role" = 'hero';--> statement-breakpoint
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_idempotency_unique" UNIQUE("product_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_idempotency_key_check" CHECK ("product_media"."idempotency_key" IS NULL OR "product_media"."idempotency_key" ~ '^[a-zA-Z0-9_-]{1,128}$');--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_price_pair_check" CHECK (("products"."price_amount" IS NULL) = ("products"."price_currency" IS NULL));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_price_amount_check" CHECK ("products"."price_amount" IS NULL OR ("products"."price_amount" >= 0 AND "products"."price_amount" <= 1000000000000));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_price_currency_check" CHECK ("products"."price_currency" IS NULL OR "products"."price_currency" ~ '^[A-Z]{3}$');