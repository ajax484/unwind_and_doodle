-- Migration: Support optional product_id (general store reviews), optional rating,
-- organization_id scoping, and homepage featuring with manual sort order.
-- Date: 2026-12-04

-- 1. Make product_id nullable for general store reviews
ALTER TABLE "public"."reviews" ALTER COLUMN "product_id" DROP NOT NULL;

-- 2. Make rating nullable for written-only feedback and update check constraint
ALTER TABLE "public"."reviews" ALTER COLUMN "rating" DROP NOT NULL;

ALTER TABLE "public"."reviews" DROP CONSTRAINT IF EXISTS "reviews_rating_valid";
ALTER TABLE "public"."reviews"
  ADD CONSTRAINT "reviews_rating_valid"
  CHECK ("rating" IS NULL OR ("rating" >= 1 AND "rating" <= 5));

-- 3. Add organization_id for direct multi-tenant scoping (even when product_id is NULL)
ALTER TABLE "public"."reviews"
  ADD COLUMN IF NOT EXISTS "organization_id" "uuid" REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

UPDATE "public"."reviews" r
SET "organization_id" = p."organization_id"
FROM "public"."products" p
WHERE r."product_id" = p."id"
  AND r."organization_id" IS NULL;

CREATE INDEX IF NOT EXISTS "idx_reviews_organization_id"
  ON "public"."reviews" ("organization_id");

-- 4. Add homepage featuring columns
ALTER TABLE "public"."reviews"
  ADD COLUMN IF NOT EXISTS "is_featured" boolean NOT NULL DEFAULT false;

ALTER TABLE "public"."reviews"
  ADD COLUMN IF NOT EXISTS "featured_order" integer;

CREATE INDEX IF NOT EXISTS "idx_reviews_homepage_featured"
  ON "public"."reviews" ("status", "is_featured" DESC, "featured_order" ASC NULLS LAST, "created_at" DESC);

-- 5. Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
