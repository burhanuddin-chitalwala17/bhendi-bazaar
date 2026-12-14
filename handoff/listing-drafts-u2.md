# Handoff — listing-drafts U2 (done)

- **Written:** 2026-12-14, by the U2 build session
- **Branch:** `ai-listing-build` (chain A)
- **TRD:** [D2, D3](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 2. Closes A12 and A13's on-sale half.
  It also did most of U3 (decisions Q26): the whole tree typechecks.

## Files changed
- `prisma/schema.prisma` and `prisma/migrations/20261214090000_product_drafts_understood/`:
  - New columns: `putOnSaleAt` (backfilled from `createdAt` read as UTC, default now), `madeAsDraft`, `draftStep`.
  - Six columns made nullable, and the three checks added.
  - The type trigger is null-safe: no category, no type.
  - The price-history trigger fires on `price, putOnSaleAt` and records only while the product is on sale.
  - `fillFromMarketplace` locks only a product on sale.
- `server/catalog/product.visibility.ts` adds four functions (decisions Q25):
  - `toOnSale` returns null for a draft.
  - `mustBeOnSale` throws.
  - `keepOnSale(rows, where)` drops the row and logs it, because meeting a draft there is a defect.
  - `onlyOnSale(rows)` drops the row silently, for reads that meet drafts on purpose and refuse them (D6).
- Catalog:
  - Storefront and quote reads are narrowed: `checkoutFacts`, `listForPricing`, `listForAllocation`, `listForStockCheck`.
  - So are the channels-facing reads (`forListing`, `settleFacts`, `compareFacts`, `listForMatching`, `familyMembers`, `marketplaceFacts`) and the pickers.
  - A draft is no copy source.
  - `namesByIds` returns null for a draft's name.
  - `mainProductTypeForOrg` moved to `product-lookup.repository.ts`, which keeps the read repository under its 26 KB pin.
- Outside catalog:
  - `mustBeOnSale` in places a draft never reaches: order lines (`toWireShipmentItems`), bidding events, the ledger's order lines, marketplace links, promotion targets and org reviews.
  - Cart, abandoned carts and wishlist drop and log a line that does not narrow (`keepLinesOnSale`, D5).
  - The seller console (`admin/products.dal.ts`) leaves drafts out of its list, and a draft's detail reads as not found. U10 and U11 widen both.
  - A null `description` reads as `""` where a DTO needs a string; only a draft can lack one.
- Tests:
  - New: `unit/no-money-fallback.test.ts` (`??` and `||`, with one exemption) and `helpers/draft-fixture.ts` (`makeDraft(orgId, overrides)`).
  - New: `integration/product-drafts-release-n.test.ts`, 10 tests: A12, A13, the three checks, price history, the type trigger, and the list drop.
  - Seven integration files wrap their own rows in `mustBeOnSale`.

## Mutations recorded
- `getStats` `?? 0` → `no-money-fallback` red.
- `toOnSale`'s null check removed → `product-drafts-release-n` red.
- Old trigger functions loaded into `bhendi_bazaar_ci` → 4 tests red; the new functions turn them green again.

## Seams for the next units
- **U3:** what is left is to check the narrowing choices above, domain by domain, against D3, and log any change. If nothing changes, say so in its handoff and move to U4.
- **U4:**
  - `AVAILABLE` is still `{ archivedAt: null }`. Until `ON_SALE` replaces it, only the narrowing keeps a draft with a category off the storefront.
  - Add the predicate to the reads that now use `onlyOnSale` or `keepOnSale`, so a `keepOnSale` warning means a defect again.
  - `listForPicker` and the console list post-filter rows while their `total` still counts drafts; once `ON_SALE` is in the query, drop the post-filter so count and rows agree.
- **U6:** D6's picker half is already done (`listWithSku`, `listForMatching`, `settleFacts`, `compareFacts`, `familyMembers`, the copy picker and source, the offer pickers). Only the write refusals (`assertOnSale`) remain.
- **U5:**
  - Cart and wishlist already drop and log a line that is not on sale. `updateCart` still has to refuse one.
  - `archivedAmong` and `fromWithdrawnOrgAmong` call `mustBeOnSale` per row. That is safe while the archive gate runs first; `notOnSaleAmong` replaces both.
  - The quote reads are narrowed already.
  - D5's "That item is no longer available" wording is still to do.
- **U8 / U11:** the media library's `label` is null for an unnamed draft (`media-library-grid.tsx` renders it blank). It needs a copy-module word.

## Surprises
- The environment's stop hook refuses a red `tsc`. Every unit must leave the whole tree typechecking.
- `prisma migrate reset` refuses to run without the owner's consent. The migration's backfill was edited after it was applied to `bhendi_bazaar_ci`, and `migrate status` reads up to date.
- For integration tests, set `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci`.

## Verify
- `npm run gate`: typecheck, unit tests and boundary lint all PASS.
- `npm run test:integration` with that `DATABASE_URL`: 102 files and 773 tests pass.
