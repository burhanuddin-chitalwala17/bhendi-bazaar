-- listing-drafts U2 (D2, ADR-0088): release N learns that a product may be a draft, and makes none.
-- Drops nothing: three columns are added, six are made nullable, every existing row keeps its values
-- and is put on sale at its own createdAt.

ALTER TABLE "Product" ADD COLUMN "putOnSaleAt" TIMESTAMPTZ(3);
-- "createdAt" is a timestamp without zone, written in UTC: read it as UTC whatever the session's zone.
UPDATE "Product" SET "putOnSaleAt" = "createdAt" AT TIME ZONE 'UTC';
-- The default keeps every creator that is not the draft create (sheet, marketplace, seed) on sale.
ALTER TABLE "Product" ALTER COLUMN "putOnSaleAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Product" ADD COLUMN "madeAsDraft" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "draftStep" TEXT;

ALTER TABLE "Product" ALTER COLUMN "slug" DROP NOT NULL,
  ALTER COLUMN "name" DROP NOT NULL,
  ALTER COLUMN "description" DROP NOT NULL,
  ALTER COLUMN "price" DROP NOT NULL,
  ALTER COLUMN "categoryId" DROP NOT NULL,
  ALTER COLUMN "thumbnail" DROP NOT NULL;

ALTER TABLE "Product" ADD CONSTRAINT "Product_draft_not_archived"
  CHECK (NOT ("putOnSaleAt" IS NULL AND "archivedAt" IS NOT NULL));
ALTER TABLE "Product" ADD CONSTRAINT "Product_on_sale_has_basics"
  CHECK ("putOnSaleAt" IS NULL OR ("name" IS NOT NULL AND "slug" IS NOT NULL AND "price" IS NOT NULL
    AND "categoryId" IS NOT NULL AND "thumbnail" IS NOT NULL));
-- Only rows made as drafts meet the minimum; older, sheet and marketplace rows are exempt (R13, A12).
ALTER TABLE "Product" ADD CONSTRAINT "Product_put_on_sale_complete"
  CHECK (NOT "madeAsDraft" OR "putOnSaleAt" IS NULL
    OR (btrim(coalesce("description", '')) <> '' AND coalesce("weight", 0) > 0));

-- No category, no type: a draft may not have chosen one yet.
CREATE OR REPLACE FUNCTION bb_product_type_from_category() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  t text := bb_category_type(NEW."categoryId");
BEGIN
  IF NEW."categoryId" IS NULL THEN NEW."productType" := NULL;
  ELSIF t IS NOT NULL THEN NEW."productType" := t; END IF;
  -- A kind the new type does not hold is cleared, as a marketplace's type answer does (marketplace-facts Q25).
  IF NEW."kind" IS NOT NULL AND NEW."productType" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "ProductType" pt, jsonb_array_elements(CASE WHEN jsonb_typeof(pt."kinds") = 'array' THEN pt."kinds" ELSE '[]'::jsonb END) k
    WHERE pt."key" = NEW."productType" AND k ->> 'key' = NEW."kind") THEN
    NEW."kind" := NULL;
  END IF;
  RETURN NEW;
END
$fn$;

-- A price is history only once it is offered: on going on sale, or changing while on sale (R7, A6).
-- "On sale" here is putOnSaleAt set, archived or not, so an archived product's repricing is kept as before.
CREATE OR REPLACE FUNCTION "record_product_price"() RETURNS trigger AS $$
BEGIN
  IF NEW."putOnSaleAt" IS NOT NULL AND (
       TG_OP = 'INSERT'
       OR OLD."putOnSaleAt" IS NULL
       OR NEW."price" IS DISTINCT FROM OLD."price") THEN
    INSERT INTO "ProductPriceHistory" ("productId", "pricePaise", "recordedAt")
    VALUES (NEW."id", NEW."price", clock_timestamp());
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER "Product_price_history" ON "Product";
CREATE TRIGGER "Product_price_history"
  AFTER INSERT OR UPDATE OF "price", "putOnSaleAt" ON "Product"
  FOR EACH ROW EXECUTE FUNCTION "record_product_price"();
