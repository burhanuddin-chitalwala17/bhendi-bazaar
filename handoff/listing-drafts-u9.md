# Handoff — listing-drafts U9 (done; the measure row and the saved query)

- **Written:** 2026-12-18, by the U9 build session
- **Branch:** `ai-listing-build` (chain A, local build mode: committed, never pushed)
- **TRD:** [D14](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 9 [MIGRATION]. Decision Q38 logs the choices U9 made.
  U10 is **not** started; U11 follows U9 and U10.

## What U9 did
- **Table:** `ProductMeasure` and enum `MeasureMadeAs` (migration `20261218120000_product_measure`, additive). Keyed by `productId`,
  no foreign key, index `(orgId, startedAt)`. The TRD's `answeredBySeller` is **`answeredByShop`**: the vocabulary guard retires
  "seller" from `server/` and `prisma/` (Q38).
- **Listing:** `product-measure.repository.ts` (the one writer; every write is one upsert in the quiet scope), `product-measure.service.ts`
  (public face; every write is logged, never thrown), `product-measure.types.ts` (`MADE_AS`, DTOs), `product-measure.ts` (pure
  `questionShare`, `countCopied`). `ProductMeasure` joined `QUIET_TABLES`.
- **Writers wired:** `createDraft`/`saveDraft`/`removeDraft`/`putOnSale` in `admin.product.service.ts` (after commit); `createProduct`
  (`FORM`/`TEAM`), `updateProduct` (`BEFORE_DRAFTS`, first save of an older product), the sheet's `createProducts` (`SPREADSHEET`), marketplace
  settle and family settle (`MARKETPLACE`). `copiedFields` moved into `product-draft.shape.ts` to keep the service under 25 KB.
- **Query:** `queries/ai-listing-measures.sql` (M1, M2, M3, M5, M8, run length; read-only, IST days); how to run it is in `docs/OPERATIONS.md`.
  Docs: `docs/contracts/listing.md`, `module-boundaries` (listing surface gains `product-measure.service` and `.types`).

## Seams for the next units
- **U10:** the device already sends `activeSeconds` and `stepChanged` (stripped before the write); `activeSeconds` now reaches the row by `+=`.
  The cap per call is the schema's 900.
- **U11:** the Drafts list reads the team label from `productMeasureService.madeAs(ids)` (a product with no row is absent: treat as not team).
- **Later parts:** `assistantWaitMs`, the `suggestion*` counters, `answeredByAssistant` and `CHAT`/`BULK` have columns and no writer yet;
  add the writer to `productMeasureRepository` (one repository), not beside it.

## Surprises
- A save that names stock and answers costs 11 statements now, not 10 (one more after commit); the budget test says 11 (Q38). A plain save stays within 7.
- `qualifiedAt` is read inside the upsert from what the product holds (a photograph row and a name, description, price, category, weight or stock row), so it
  is true to the database, not to what the device named in this save. The census lists the repository as "sees drafts on purpose".
- `product.repository.ts` and the service are untouched in size; `admin.product.service.ts` is 25.0 KB, just under the cap.
- Disposable DB: `prisma migrate deploy` applied U9's migration; the drift diff vs the schema also lists a `Notice` table and others (pre-existing, not U9).

## Verify
- `npx tsc --noEmit -p .` clean; unit suite green with the docs counts rebuilt (`npm run docs:index`).
- `DATABASE_URL=postgresql://burhanuddin.c@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/product-measure.test.ts tests/integration/db-ops-budget.test.ts tests/integration/read-cache-tables.test.ts`.
- `psql "$DATABASE_URL" -v window_start="'2026-01-01'" -v window_end="'2028-01-01'" -f queries/ai-listing-measures.sql`.
