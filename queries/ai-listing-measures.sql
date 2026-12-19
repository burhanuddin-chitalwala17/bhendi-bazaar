-- The AI listing's success measures M1, M2, M3, M5, M6, M8 and M9 (ai-listing spec.md; programme Q23, Q25; listing-drafts D14).
-- The other measures join later parts' tables and are added by them. Read-only; how to run it: docs/OPERATIONS.md.
--
--   psql "$DATABASE_URL" -v window_start="'2027-01-01'" -v window_end="'2027-03-02'" -f queries/ai-listing-measures.sql
--
-- A window is the 60 days after a subfeature's release, leaving out its first 14 days (spec.md). Dates are IST days.
-- Products on sale before drafts (`BEFORE_DRAFTS`), made from a marketplace listing (`MARKETPLACE`) or by a sheet
-- (`SPREADSHEET`) never started as a draft, so M1 to M3 leave them out; M8 counts only new products.

\set ON_ERROR_STOP on
BEGIN READ ONLY;

-- The two dates are read as IST days, whatever the server's zone.
SET LOCAL TIME ZONE 'Asia/Kolkata';

-- Run length (Q33): a short run makes the before-and-after measures less reliable, so this says how long it was.
SELECT 'run length' AS measure,
       min("startedAt")::date AS first_draft,
       max("startedAt")::date AS last_draft,
       (max("startedAt")::date - min("startedAt")::date) AS days,
       count(*) AS products
FROM "ProductMeasure" WHERE "madeAs" <> 'BEFORE_DRAFTS';

-- M1: median active minutes (device time plus the assistant's wait) from draft start to Put on sale. One product at a
-- time, so bulk, spreadsheet and team are out; copies are reported apart. By category, beside M2's share.
WITH made AS (
  SELECT m."madeAs", c."name" AS category,
         m."activeSeconds" / 60.0 + m."assistantWaitMs" / 60000.0 AS minutes
  FROM "ProductMeasure" m
  JOIN "Product" p ON p."id" = m."productId"
  LEFT JOIN "Category" c ON c."id" = p."categoryId"
  WHERE m."madeAs" IN ('FORM', 'COPY')
    AND m."putOnSaleAt" >= :window_start::timestamptz AND m."putOnSaleAt" < :window_end::timestamptz
    -- A row made at Put on sale, or by a legacy create, has no draft time behind it: it would pull the median to zero.
    AND m."putOnSaleAt" > m."startedAt"
)
SELECT 'M1' AS measure, "madeAs", coalesce(category, 'all categories') AS category, count(*) AS products,
       round((percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes))::numeric, 2) AS median_minutes
FROM made GROUP BY GROUPING SETS (("madeAs"), ("madeAs", category)) ORDER BY "madeAs", category NULLS FIRST;

-- M2: drafts qualified at least 7 days before the window ends, qualified inside it: the share put on sale within 7 days
-- of qualifying. A removed draft stays in the count and never in the share. Bulk is reported apart.
SELECT 'M2' AS measure, ("madeAs" = 'BULK') AS bulk, count(*) AS qualified,
       count(*) FILTER (WHERE "putOnSaleAt" <= "qualifiedAt" + interval '7 days') AS put_on_sale_within_7_days,
       round(100.0 * count(*) FILTER (WHERE "putOnSaleAt" <= "qualifiedAt" + interval '7 days') / nullif(count(*), 0), 1) AS percent
FROM "ProductMeasure"
WHERE "qualifiedAt" >= :window_start::timestamptz AND "qualifiedAt" <= :window_end::timestamptz - interval '7 days'
  AND "madeAs" NOT IN ('BEFORE_DRAFTS', 'MARKETPLACE', 'SPREADSHEET')
GROUP BY ("madeAs" = 'BULK') ORDER BY bulk;

-- M3: of the products put on sale whose type asks at least one question, the median share the shop answered, by type.
-- Answers a copy brought are reported apart (`copied`); an answer inherited from a brand, family or default is no one's.
SELECT 'M3' AS measure, p."productType" AS type, count(*) AS products,
       round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m."answeredByShop"::numeric / m."questionsAsked"))::numeric * 100, 1) AS median_percent_by_shop,
       round(avg(m."answeredByCopy"::numeric / m."questionsAsked") * 100, 1) AS average_percent_copied
FROM "ProductMeasure" m
JOIN "Product" p ON p."id" = m."productId"
WHERE m."questionsAsked" > 0 AND m."madeAs" NOT IN ('BEFORE_DRAFTS', 'MARKETPLACE', 'SPREADSHEET')
  AND m."putOnSaleAt" >= :window_start::timestamptz AND m."putOnSaleAt" < :window_end::timestamptz
GROUP BY p."productType" ORDER BY p."productType";

-- M5 (diagnostic, no aim): suggested fields kept, edited or cleared.
SELECT 'M5' AS measure, sum("suggestedKept") AS kept, sum("suggestedEdited") AS edited, sum("suggestedCleared") AS cleared
FROM "ProductMeasure"
WHERE "putOnSaleAt" >= :window_start::timestamptz AND "putOnSaleAt" < :window_end::timestamptz;

-- M6: writing spend per product put on sale that had at least one suggestion call, in paise, with the 90th percentile per product.
-- The ledger counts a call once: its cost when settled, its reservation while it is not (the spend guard's sum).
WITH spend AS (
  SELECT split_part(w."subjectKey", ':', 2) AS product_id, sum(coalesce(w."costPaise", w."reservedPaise")) AS paise
  FROM "Writing" w WHERE w."purpose" = 'listing_suggest' GROUP BY 1
)
SELECT 'M6' AS measure, count(*) AS products, sum(spend.paise) AS spend_paise,
       round(sum(spend.paise)::numeric / nullif(count(*), 0), 1) AS paise_per_product,
       round((percentile_cont(0.9) WITHIN GROUP (ORDER BY spend.paise))::numeric, 1) AS p90_paise
FROM "ProductMeasure" m JOIN spend ON spend.product_id = m."productId"
WHERE m."putOnSaleAt" >= :window_start::timestamptz AND m."putOnSaleAt" < :window_end::timestamptz AND m."madeAs" <> 'BULK';

-- M9: writing calls by how they ended, by shop and in all, then the shops at each limit and the days suggestions were refused.
SELECT 'M9 calls' AS measure, "state", count(*) AS calls, coalesce(sum("costPaise"), 0) AS paise
FROM "Writing" WHERE "purpose" = 'listing_suggest' AND "createdAt" >= :window_start::timestamptz AND "createdAt" < :window_end::timestamptz
GROUP BY "state" ORDER BY "state";
SELECT 'M9 shops at a limit' AS measure, "refusedFor" AS reason, count(DISTINCT "orgId") AS shops, count(*) AS refusals,
       count(DISTINCT ("askedAt")::date) AS days
FROM "AssistAsk" WHERE "refusedFor" IS NOT NULL AND "askedAt" >= :window_start::timestamptz AND "askedAt" < :window_end::timestamptz
GROUP BY "refusedFor" ORDER BY "refusedFor";

-- M8 (read, no aim): new products, sheet and marketplace ones included, where a suggestion was asked for, and where one was applied.
SELECT 'M8' AS measure, count(*) AS new_products,
       count(*) FILTER (WHERE "suggestionAsked") AS asked,
       count(*) FILTER (WHERE "suggestionApplied") AS applied
FROM "ProductMeasure"
WHERE "madeAs" NOT IN ('BEFORE_DRAFTS')
  AND "startedAt" >= :window_start::timestamptz AND "startedAt" < :window_end::timestamptz;

COMMIT;
