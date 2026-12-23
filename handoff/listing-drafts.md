# Handoff — ai-listing/listing-drafts

- **Written:** 2026-12-14, by the planning session, once the owner accepted the TRD (ADR-0085)
- **Spec and TRD:** [`docs/specs/ai-listing/listing-drafts/`](../docs/specs/ai-listing/listing-drafts/) — trd.md's Delivery is the source; this copies it
- **Feature branch:** `ccr-4b1a676a-hyk21k` (all planning; the chains merge back into it)
- **Programme order and chains:** [ai-listing.md](ai-listing.md)

> Each unit is one new session: paste its prompt, build only that unit, write
> `handoff/listing-drafts-u<n>.md` at its end, start the next unit, stop (`.claude/skills/bb-build/SKILL.md`).

## Before the first unit
Release N (U1–U6) ships alone and makes no draft. Release N+1 is U7–U11.

## Units
U6 ends release N: the owner releases U1–U6 from U6's commit (listing-drafts Q13); the chain carries on with U7, which starts release N+1.


### U1 — independent
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 1` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** Move the lookups to `product-lookup.repository.ts`; lower the pin; move census entries (D1). No behaviour.
- **Files:** `server/catalog/product.repository.ts`, `catalog/product-lookup.repository.ts` (new), their callers in `server/catalog/` and `server/channels/`, `tests/unit/file-size.test.ts`, `tests/unit/product-visibility.test.ts`.

### U2 — after U1 · [MIGRATION]
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 2` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** Columns, checks, triggers, the narrowed type and catalog's own readers, the `?? 0` scan (D2, D3). Closes A12, A13's on-sale half.
- **Files:** `prisma/schema.prisma`, `prisma/migrations/<new>/migration.sql` (header cites ADR-0088), `server/catalog/product.read.repository.ts`, `server/catalog/product.repository.ts`, `server/catalog/product.types.ts`, `server/catalog/product.service.ts`, the other `server/catalog/` files `tsc` names, `unit/no-money-fallback.test.ts` (new), `helpers/draft-fixture.ts` (new).

### U3 — after U2
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 3` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** The narrowed type in the other domains: the 31 files outside catalog that include a product (D3), by domain — checkout and cart (`server/checkout/order.repository.ts`, `server/cart/cart.repository.ts`, `server/cart/admin.cart.repository.ts`), promotions (`promotion.repository.ts`, `price-context.ts`, `promotion.types.ts`, `admin.promotion.service.ts`), bidding, channels, listing, wishlist, payouts, analytics, content, and `src/data-access-layer/`, `src/domain/product.ts`. No behaviour.
- **Files:** those named.

### U4 — after U3
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 4` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** Predicate's three forms, shelves and their alias, every reader classified, census widened (D4). Behaviour: shelves. Closes R8's counts, A2's reads.
- **Files:** `server/catalog/product.visibility.ts`, `server/catalog/product.read.repository.ts`, `catalog/product-lookup.repository.ts`, the 34 files the census lists, `tests/unit/product-visibility.test.ts`, `src/lib/validation/schemas/product-list.schema.ts`, `src/components/product/console/productsList/index.tsx`, `src/components/org/console/tabs/AdminOrgProducts.tsx`, `src/app/(org)/org/[orgId]/products/page.tsx`.

### U5 — after U4
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 5` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** Buyer gates: sale gate, quotes, cart, list reads filtering, the stock hint (D5). Closes A2's checkout half.
- **Files:** `server/catalog/product.sale-gate.ts`, `server/checkout/sale-gates.ts`, `server/checkout/pricing.ts`, `server/checkout/reservation.ts`, `server/checkout/basket-discounts.ts`, `server/checkout/parcel-preview.service.ts`, `src/app/api/checkout/promotions/quote/route.ts`, `src/app/api/products/check-stock/route.ts`, `server/cart/cart.service.ts`, `server/wishlist/wishlist.repository.ts`, integration tests.

### U6 — after U5
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 6` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** Attach refusals, the sheet's SKU pool, archive skipping drafts, the rollback line (D6–D8). Closes A2's attach half, A13.
- **Files:** `server/promotions/promotion.service.ts`, `server/promotions/targeting.ts`, `server/promotions/admin.promotion.service.ts`, `server/bidding/bidding.service.ts`, `server/channels/channel-import.service.ts`, `server/channels/channel-settle.service.ts`, `server/channels/channel-family.service.ts`, `src/components/product/console/productsList/components/ProductRowMenu.tsx`, `server/catalog/admin.product.service.ts`, `server/catalog/product-bulk.service.ts`, `server/catalog/product-team.service.ts`, `server/catalog/bulk/bulk-product.service.ts`, `docs/OPERATIONS.md`, integration tests.

### U7 — after U6 (release N+1 starts)
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 7` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** Quiet scope: ALS, the plugin's refusal and tag, `noteStatement`, tests (D9).
- **Files:** `shared/quiet-writes.ts` (new), `server/shared/prisma.ts`, `server/shared/table-writes.ts`, `tests/integration/db-ops-budget.test.ts`, `tests/integration/read-cache-tables.test.ts`.

### U8 — after U7 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 8` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** Draft schema, commands with the second read move, Put on sale with the stock hint's reason key (moved from U5, Q29), routes, the retired create route, media confirm, team path, feature registry, Invariant 4's wording (D1, D10–D13). Behaviour: drafts exist through the API. Closes A3–A7, A9, A10, A15, R15 server side.
- **Files:** `lib/validation/schemas/product-draft.schema.ts` (new), `server/catalog/product.repository.ts`, `catalog/product-lookup.repository.ts`, `catalog/product.sale-minimum.ts` (new), `server/catalog/admin.product.service.ts`, `server/catalog/product-team.service.ts`, `server/catalog/media-asset.service.ts`, the media confirm route, four `src/app/api/org/[orgId]/products/…` routes and the admin twins, `src/app/api/org/[orgId]/products/route.ts` (POST removed), `server/subscriptions/feature-registry.ts`, `docs/contracts/catalog.md`, `tests/unit/file-size.test.ts`, `CLAUDE.md`, `docs/CONVENTIONS.md`.

### U9 — after U8 · [MIGRATION]
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 9` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** `ProductMeasure`, its service and the saved query (D14). Closes A11, R12.
- **Files:** `prisma/schema.prisma`, migration, `listing/product-measure.repository.ts`, `listing/product-measure.service.ts`, `listing/product-measure.types.ts` (new), `server/catalog/admin.product.service.ts`, `server/catalog/bulk/bulk-product.service.ts`, `server/channels/channel-settle.service.ts`, `queries/ai-listing-measures.sql` (new), `docs/OPERATIONS.md`, `docs/contracts/listing.md`, `tests/unit/module-boundaries.test.ts`.

### U10 — after U8
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 10` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** The form on a draft: autosave hook, offline store, active seconds, save line, conflict, Put on sale, S3, S4 changes, S5, opening at the step (D15, D17; ux.md S2–S5). Closes A1, A3, A5, A14, A15 on screen, Q16.
- **Files:** `src/components/shared/forms/product/index.tsx`, `ProductStepsForm.tsx`, `useDraftAutosave.ts`, `useActiveSeconds.ts`, `SaveLine.tsx`, `AlmostThereSheet.tsx` (new), `lib/offline/draft-store.ts` (new), `product-copy.ts`, `useEditRebase.ts`, `src/components/product/console/productsApiClient.ts`, `src/components/product/console/useProducts.ts`, `src/components/product/console/productAdd/`, `src/app/(org)/org/[orgId]/products/new/page.tsx`.

### U11 — after U9, U10
- **Prompt:** `/bb-build ai-listing/listing-drafts unit 11` — on branch `ai-listing-build`, reading `handoff/listing-drafts.md` and the previous unit's handoff
- **What:** Drafts tab, renamed tabs and badge, the draft's page, home line, setup list, Carry on, admin tab, Q19's rename, the shelf alias dropped (D4, D16; ux.md S1, S6–S9). Closes A16, A17, R8, R18.
- **Files:** `src/components/product/console/productsList/`, `ProductsView.tsx`, `console-copy.ts`, `src/app/(org)/org/[orgId]/products/page.tsx`, `src/app/(org)/org/[orgId]/products/[id]/page.tsx`, `src/components/org/home/setup-list.tsx`, `home-copy.ts`, `setupApiClient.ts`, the setup list's server read, `src/components/shared/forms/product/DraftNotice.tsx`, `TeamBanner.tsx`, `src/data-access-layer/admin/products.dal.ts`, the admin products list.

## After the last unit
Start `ai-listing/ai-listing-assist` U4 on `ai-listing-build`, as [ai-listing-assist.md](ai-listing-assist.md) says, under the three-session limit (assist U1–U3 are chain B).
