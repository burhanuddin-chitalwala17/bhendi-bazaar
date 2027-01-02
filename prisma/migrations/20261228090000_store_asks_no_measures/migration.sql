-- Bhendi-Bazaar.Com asks no measure of a product type: a buyer here does not need a bag's length to buy it.
-- A marketplace that wants one still asks, through its channel map and readiness, never through this flag.
UPDATE "ProductType" pt
SET "measures" = (
  SELECT COALESCE(jsonb_agg(jsonb_set(m, '{required}', 'false'::jsonb) ORDER BY ord), '[]'::jsonb)
  FROM jsonb_array_elements(pt."measures") WITH ORDINALITY AS t(m, ord)
)
WHERE jsonb_typeof(pt."measures") = 'array' AND jsonb_array_length(pt."measures") > 0;
