# Handoff — listing-drafts U5 (done)

- **Written:** 2026-12-14, by the U5 build session
- **Branch:** `ai-listing-build` (chain A)
- **TRD:** [D5](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 5. Closes A2's checkout half.
  decisions Q29 logs where U5 departed from D5's wording; D5 and the Test plan were edited to match.

## What U5 did
- `product.read.repository.ts`: `notOnSaleAmong` (`NOT: ON_SALE`, returns `{ id, name, draft }`) replaces
  `archivedAmong`; `checkoutFacts`, `listForPricing`, `listForAllocation`, `listForStockCheck` take
  `NOT_DRAFT`; `lowestListPricesSince` tests `putOnSaleAt` in its SQL. A draft is now missing to every
  quote, as a deleted product is (the quote route's 409, check-stock's "Unknown product", the order's
  NotFoundError in `priceLines`).
- `product.sale-gate.ts`: `assertNotArchived` → `assertOnSale`. A draft is always "That item is no longer
  available." even when it has a name (a buyer never saw it); an archived product is still named.
- Cart: `productService.draftsAmong` (new); `updateCart` refuses drafts only, `syncCart` drops them;
  `cart.repository` and `wishlist.repository` reads filter `NOT_DRAFT`. Archived lines behave as before (Q29).
- Census: the read repository's note left "pending U5"; `notOnSaleAmong` is now `sees drafts on purpose`.

## Files changed
- the sale gate, `sale-gates.ts`, the read repository, `product.service.ts`
- `cart.service.ts`, `cart.repository.ts`, `wishlist.repository.ts`
- comments: `pricing.ts`, `reservation.ts`, `org.sale-gate.ts`, `product.repository.ts`
- tests: new `integration/product-drafts-checkout.test.ts`; `product-archive` and `org-sale-gate` renamed
  to `assertOnSale`; the census
- `quote/route.ts`, `check-stock/route.ts`, `basket-discounts.ts` and `parcel-preview.service.ts` needed no
  edit: each already treated a missing row as unavailable

## Mutations recorded (all in product-drafts-checkout)
`NOT_DRAFT` removed from checkoutFacts and from listForPricing; `NOT: ON_SALE` → archived only; the SQL's
`putOnSaleAt` test removed; the gate naming a draft; `updateCart`'s refusal; `syncCart`'s filter; the cart
read's and the wishlist read's `NOT_DRAFT`. Each one turned the suite red.

## Seams for U6
- The attach refusals (D6) can ask `productsRepository.notOnSaleAmong` (or `draftsAmong` on the service).
- `listByIds` (a promotion's targets) is still U6's.
- **The stock hint moved to U8** (Q29). It is Put on sale's 422 reason key, and `handoff/listing-drafts.md` U8 says so.
- `product.read.repository.ts` is at 25.9 KB against its 26 KB pin, so there is no room left: move a read out before adding one.

## Surprises
- As in every unit so far: Postgres was down, `bhendi_bazaar_ci` lacked U2's migration, and the Prisma client was stale.
- `npm run gate` failed once on ARCHITECTURE.md's test-file count. `npm run docs:index` fixes it.

## Verify
- `npm run gate`: PASS. Unit tests: 345 files, 3776 tests.
- `npm run test:integration` with `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci`:
  104 files and 784 tests pass.
