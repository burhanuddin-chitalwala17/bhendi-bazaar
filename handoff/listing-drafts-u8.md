# Handoff — listing-drafts U8 (done; drafts exist through the API)

- **Written:** 2026-12-18, by the U8 build session
- **Branch:** `ai-listing-build` (chain A, local build mode: committed, never pushed)
- **TRD:** [D1, D10–D13](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 8. Decisions Q32–Q37 log the
  choices U8 made. U9 and U10 are **not** started; both follow U8.

## What U8 did
- **Read move (D1).** `getProducts`, `getStats`, `teamEditedSummary`, `countDeleteBlockers`, `listCopyOptions`,
  `getProductById` and the select helpers (`PRODUCT_DETAILS_SELECT`, `withAnswers`) now live in
  `product-lookup.repository.ts`. The pure write shapes (`mediaWrite`, `listingIdentity`, `isEmptyEntry`) moved to
  `catalog/product-write-shapes.ts`. `product.repository.ts` pin: 49 → 45 KB.
- **Commands** on the one repository: `createDraft`, `patchDraft`, `removeDraft` (each in `quietDraftWrites`) and `putOnSale`
  (loud; ends with `noteTables(QUIET_TABLES)`). `lockDraft` is private there. Stock goes through
  `stockRepository.setDraftRows` and `announce`.
- **Pure rules:** `product.sale-minimum.ts` (`saleMinimum`), `product-draft.types.ts` (steps, `SALE_ITEM`, the DTOs, messages),
  `product-draft.shape.ts` (`draftColumns`, `draftMediaWrite`, `hasContent`).
- **Service:** `productsService.createDraft/saveDraft/removeDraft/putOnSale`; `productTeamService` twins. A product on sale
  and a draft refuse each other's save (`updateProduct` says "Use the draft save").
- **Routes:** org `POST …/products/drafts`, `PATCH|DELETE …/[id]/draft`, `POST …/[id]/put-on-sale`; admin twins
  (`/api/admin/orgs/[id]/products/drafts`, `/api/admin/products/[id]/draft|put-on-sale`). `POST …/products` is gone.
  All four org routes are `{ core: FREE }` in the feature registry.
- **Docs:** `docs/contracts/catalog.md` (new section), `CLAUDE.md` Invariant 4, Verified dates.

## Seams for the next units
- **U9:** each draft command should write the measure row *after* commit, never inside. `createDraft`/`patchDraft` return
  `DraftSavedDTO`; `activeSeconds` and `stepChanged` are on the service input and already stripped before the write, so U9
  reads them in `admin.product.service.ts` (`draftWrite`, `createDraft`, `saveDraft`). `putOnSale` returns the product; the
  measure's "questions share" is read there. `madeAs` for a team draft is `TEAM`: `productTeamService.createDraft`.
- **U10:** the device sends `salePrice` at Put on sale (Q32), not in autosaves it expects to be kept. Refusals are field
  errors (409 `sku`, 409 `seenVersion`, 400 `salePrice`) in the standard envelope; Put on sale `422` carries `missing` and `reason`.
  Photographs in a draft stay untagged until Put on sale (Q34). `ProductDraftDTO` for the form's read is U10's: U8 only
  names `DraftSavedDTO` (create/save answer). `getProductById` now selects `putOnSaleAt` and `draftStep`.
- `DRAFT_STEPS` is the closed set of step keys; `product-steps.ts` has the same five keys, which U10 should derive from it.

## Known gap
- The org portal's "Add product" still calls the retired `POST /api/org/[orgId]/products` (`useProducts.ts`,
  `productsApiClient.createProduct`): a 405 until U10 moves the form to drafts (Q23). U8 must not ship without U10.

## Not proven by mutation
- Put on sale's slug-collision retry (`product.repository.ts` `putOnSale` loop): two concurrent puts of one name never collided in
  tests (the free-name pre-check or the row timing settles it), so deleting the loop or the pre-check stays green. The loop is
  sound by reading (review U8); a deterministic test needs a hook between the pre-check and the update.

## Surprises
- **The media confirm route is unchanged (Q33).** It updates a `MediaAsset`, which the quiet scope refuses by design; a
  `draftId` would only run it twice.
- An autosave that names stock and answers costs 10 statements, not D15's 7 (Q35); the test holds 7 for a plain save.
- `npm run gate` prints a vitest-config warning and the gate script's grep picks up unrelated "expected" lines; read the
  unit suite directly (`--reporter=json`) when the gate says FAIL with no TS error.
- **The disposable DB was behind:** `bhendi_bazaar_ci` needed `prisma migrate deploy`; the role is the OS user, no password
  (`DATABASE_URL=postgresql://burhanuddin.c@localhost:5432/bhendi_bazaar_ci`). Seven integration suites (parcel-*, refund-start,
  courier-updates) fail there because the `Notice` table is missing though its migration is recorded: the database has drifted,
  and `jobs-enqueue`'s drift check fails for the same reason. Neither involves this unit (see the commit body).
- `git stash` pops a stash that is not yours: do not use it in this repo (there is an old one from `main`).

## Verify
- `npx tsc --noEmit -p .` clean; unit suite 3887 pass.
- `DATABASE_URL=postgresql://burhanuddin.c@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/product-drafts-commands.test.ts`
  (24 tests), plus `db-ops-budget` and `read-cache-tables`.
- Mutations (all red) are listed in the commit body.
