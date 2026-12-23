# Handoff — listing-drafts U4 (done)

- **Written:** 2026-12-14, by the U4 build session
- **Branch:** `ai-listing-build` (chain A)
- **TRD:** [D4](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 4. Closes R8's counts and A2's reads.
  decisions Q28 logs the census's scope and what stays for U5.

## What U4 did
- `server/catalog/product.visibility.ts`:
  - `AVAILABLE` is renamed `ON_SALE` (`putOnSaleAt` set, not archived), and every spread moved with it.
  - New: `NOT_DRAFT`, `DRAFTS`, `onSaleSql(alias)` (the alias is checked before `Prisma.raw`) and `shelfFromQuery`.
  - `PRODUCT_SHELVES` is `on_sale | drafts | archived | all`, where `all` = `NOT_DRAFT`.
- Shelf alias (H7): `ProductListScope.shelf` parses N−1's `available` as `on_sale`. A URL's unknown shelf already falls to `on_sale`. U11 drops `LEGACY_ON_SALE_SHELF`.
- Buyer and platform reads now carry the predicate instead of a literal `archivedAt`:
  - family siblings, categories-sold-by, readiness (both reads)
  - the public shops list, best sellers (`order.repository`)
  - channel-map's three SQL reads, `sales.repository` (`onSaleSql`)
  - ticket `dropLeftSale` (spelt out: the engine imports no catalog code)
  - the admin orgs table's counts and stock sums (`NOT_DRAFT`)
- Census (`tests/unit/product-visibility.test.ts`):
  - It now also counts raw SQL naming `"Product"`, literal `archivedAt` tests and relation reads (`products: true | { where | some … }`).
  - Every entry counts its reads under three classes, and the test fails on an unclassed entry or one with the wrong total.
  - It covers 28 files and 127 references.
- `docs/contracts/catalog.md`: the `ProductShelf` values and the alias.

## Files changed
- the visibility module, the three repositories
- `org.repository`, `org-profile.repository`, `review.repository`, `order.repository`
- listing: `channel-map`, `product-family`, `product-readiness`
- analytics: `dashboard`, `widgets`, `sales`, `attention` (comment)
- `ticket.repository`
- the products page, `AdminOrgProducts`, `productsList/index.tsx`, `product-list.schema.ts`, `types.ts`
- tests: the census, `file-cohesion` (a `RECORDED` entry for `sales.repository`), new `integration/product-drafts-reads.test.ts`; one release-n test reworded (a draft now reads as `null`, not a throw)

## Mutations recorded
- `ON_SALE` without `putOnSaleAt` → `product-drafts-reads` red.
- `all` → `{}` → `product-drafts-reads` red.
- The schema's alias removed → census red.
- The orgs count without `NOT_DRAFT` → `product-drafts-reads` red.
- `onSaleSql` swapped for a literal in `channel-map`, a stray `archivedAt: null`, and a raw `FROM "Product"` → census red each time.

## Seams for U5 (read this)
- **U5 must also edit `server/catalog/product.read.repository.ts`, which is not in its file list.**
  - Add `notOnSaleAmong` to replace `archivedAmong`.
  - Add `NOT_DRAFT` to `checkoutFacts`, `listForPricing`, `listForAllocation` and `listForStockCheck`.
  - Until then those reads rely only on `toOnSale`. That passes a draft with every on-sale field, and release N cannot make one.
  - Then move their census class notes from "pending U5" to what they do.
- `listByIds` (a promotion's chosen targets) is U6's: D6's attach refusal.
- `getStats` has no draft count yet. U11 adds it with the Drafts tab.

## Surprises
- Postgres was down, `bhendi_bazaar_ci` was missing U2's migration (`prisma migrate deploy`), and the client was stale (`npx prisma generate`).
- `npm run gate` takes about 3 minutes. Run it in the background or with a long timeout.

## Verify
- `npm run gate`: typecheck, unit tests and boundary lint all PASS.
- `npm run test:integration` with `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci`: 103 files and 778 tests pass.
