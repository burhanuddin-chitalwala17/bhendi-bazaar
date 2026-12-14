# Handoff — listing-drafts U6 (done; release N ends here)

- **Written:** 2026-12-14, by the U6 build session
- **Branch:** `ai-listing-build` (chain A)
- **TRD:** [D6–D8](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 6. Closes A2's attach half and A13.
  decisions Q30 logs where U6 departed from D6's wording; D6 and D7 were edited to match. Q9 and Q10 are now `implemented (unit 6)`.
- **Release N is complete.** The owner releases U1–U6 from this commit (Q13). `docs/OPERATIONS.md`'s rollback floor
  names this commit by its subject's `(listing-drafts U6)` suffix, so keep that suffix unique.

## What U6 did
- `product.sale-gate.ts`: `assertNotDraft(ids, field?, db?)` beside `assertOnSale`. It refuses drafts only, so an
  archived product stays an offer's target and a listing's match. It is safe outside a transaction because a
  product never goes back to draft.
- Offers: `toRow` (create and update, shop and platform) asserts it after the ownership check. `setProductMarkdown`
  refuses a draft. `listByIds` takes `NOT_DRAFT`.
- Bidding: `assertOnSale` runs inside `create`'s transaction, behind the stock lock that archiving also takes.
- Channels: `listWithSku`, `listForMatching`, `compareFacts`, `settleFacts` and `forListing` take `NOT_DRAFT`.
  Settle's and family's SKU clash checks read the new `productService.skuHolders` (drafts and archived), and name
  an unnamed draft "a draft".
- Archive: `archiveProduct` refuses a draft with `DRAFT_NOT_ARCHIVED` ("A draft is removed, not archived.").
  `bulkArchiveIn`'s candidates test `putOnSaleAt`, so a draft comes back `not_found` and the rest are archived.
  The team's bulk edit goes through the same statement.
- Sheet: the SKU pool already kept drafts. A row with a draft's SKU and a sale price is that row's error, in
  validation and again in `markdownsFor`. `listSkusTaken` now selects `putOnSaleAt`.
- `ProductRowMenu.tsx`, `channel-import.service.ts`, `targeting.ts` and `product-team.service.ts` needed no edit (Q30).

## Mutations recorded (all in `integration/product-drafts-attach.test.ts`)
16 in all, each turned the suite red: the offer assert, the gate's draft filter, the markdown assert, `listByIds`,
`forListing`, `listWithSku`, `listForMatching`, `compareFacts`, `settleFacts`, settle's `skuHolders`, archive's
refusal, `bulkArchiveIn`'s `putOnSaleAt` test, the sheet's row error, `markdownsFor`'s re-check, and bidding's
assert inside the transaction (reached by stubbing `productFacts`). The commit body lists them all.

## Seams for U7 and after
- `assertNotDraft` is the refusal for any new attach path that keeps archived products joinable.
- `product.read.repository.ts` is at 25.9 KB against its 26 KB pin, and `product.repository.ts` at 48.4 KB against 49.
- Not tested: the family SKU clash, which uses the same `skuHolders` as settle (that one is tested).

## Surprises
- As in every unit: Postgres was down, and the Prisma client was stale (`npx prisma generate`).
- A mutated run can leave an offer or a bidding event on the draft, and the Restrict foreign keys then block
  cleanup. The test's `afterAll` now deletes both by prefix.
- `npm run gate` failed once on ARCHITECTURE.md's test-file count; `npm run docs:index` fixed it.

## Verify
- `npm run gate`: PASS.
- `npm run test:integration` with `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci`:
  105 files and 790 tests pass.
