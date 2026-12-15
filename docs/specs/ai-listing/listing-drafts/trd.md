# TRD — listing-drafts

- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** catalog, with listing (the measure row)
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-14
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [ux.md](ux.md) (signed off 2026-12-13),
  [../hld.md](../hld.md) D1, D2, D3, D13, D14, [../decisions.md](../decisions.md), [../spike.md](../spike.md),
  ADR-0003, ADR-0020, ADR-0029, ADR-0053, ADR-0065, ADR-0083, ADR-0087,
  [ADR-0088 (Proposed)](../../../adr/0088-a-product-is-a-draft-until-it-is-put-on-sale.md)

> Technical approach and decisions. No code — references to existing code only, to justify a decision.
> New files are named without their top folder (`server/`, `src/`, `tests/`, `scripts/`), as
> they do not exist yet; existing files carry their full path.
> This is the low-level design of hld.md D1–D3 and D14; it restates none of them and decides what
> hld.md's last table leaves to it.

## Approach
Two releases (Q13, hld.md D1). **Release N** teaches every reader, gate and writer that a product
may be a draft, and makes none: a `putOnSaleAt` column set on every existing row and defaulted on
every existing creator, the columns a draft may lack made nullable behind a database check, one
predicate in three forms with every reader classified, the sale gate and quote paths refusing
anything not on sale before arithmetic, the attach paths refusing drafts, and archive skipping
them. **Release N+1** turns drafts on: the quiet save scope, the draft commands and their routes,
Put on sale, the measure row, and the UI of ux.md. Because N already understands drafts, rolling
N+1 back to N is safe; once N+1 has run, only N or later may serve (Q9).

The product repository is already over the file-size cap (ADR-0083: pinned at 53 KB, may only
shrink) and is the only file allowed to write `Product` (Invariant 5, which counts writers by file).
Its ceiling follows the file down at every commit (`tests/unit/file-size.test.ts`, "a pinned ceiling
follows the file down"), so room cannot be saved for a later unit: every unit that adds to the file
moves reads out of it in the same commit (D1).

## Prior art
- **Shopify** `Product.status` ACTIVE / DRAFT / ARCHIVED, and **WooCommerce** `post_status`
  draft / publish: a draft is the same record as the product, hidden from the storefront by a
  status. Followed in shape (one row, hld.md D1); departed from in representation (two timestamps
  and a check instead of an enum), argued in hld.md D1 and ADR-0088.
- **Shopify** keeps a draft's handle editable until the product is published once; we go further
  and make no slug at all until Put on sale (Q4), because Invariant 4 freezes a slug once made.
- **Google Docs / Notion autosave**: changed fields on blur or idle, last-writer conflict shown
  with both copies. Followed with compare-and-set rather than merge (product-form Q11), as today.
- **sqlcommenter** (Google's open format, built into Prisma 7 as `comments` plugins): tags each
  statement with key-value comments taken from the caller's context, before it runs. Used for the
  quiet scope (D9), which is what it was made for: attributing a statement to the code path that
  issued it.
- **Our own** `archivedAt` (ADR-0029): followed exactly for the predicate's shape — pure fragments in
  `product.visibility.ts`, the query in the repository, the refusal in a sale gate.

## Technical decisions

### Release N — drafts understood, none made

- **D1 — Room is taken in the commit that uses it (ADR-0083).** `server/catalog/product.repository.ts`
  keeps every write to `Product`; its reads move to a new `catalog/product-lookup.repository.ts`,
  in two steps:
  - **U1** moves the lookups after the class's commands (`listCategoriesSoldBy`, `listSkusTaken`,
    `countWhere`, `listFactsWhere`, `namesByIds`, `listWithSku`, `listForMatching`, `compareFacts`,
    `listLiveSkus`, `listAllSlugs`, the unlinked-media reads, `ownersOf`), about 6 KB, and lowers the
    pin to the result. No behaviour changes. U2–U6 then edit the file by predicate swaps only, each
    within the ceiling it inherits; a unit that would grow it moves one more read with it.
  - **U8**, which adds the draft commands (D11, about 5 KB), moves the console's reads in the same
    commit — `getProducts`, `getStats`, `teamEditedSummary`, `countDeleteBlockers`, `listCopyOptions`,
    `getProductById`, about 9 KB — so the file shrinks net and the pin is lowered again. If the
    measured net is not negative, the pure write-shape helpers before the class (`withAssetIds`,
    `mediaWrite`, `listingIdentity`, `withStockRows`, the entry helpers, about 7 KB) move to
    `catalog/product-write-shapes.ts`, which builds `data` objects and calls no model.

  `product-lookup.repository.ts` stays under 25 KB (about 15 KB after U8). The census in
  `tests/unit/product-visibility.test.ts` moves the moved reads' counts and notes with them.

- **D2 — Columns and the check [MIGRATION] (hld.md D1).**
  - `putOnSaleAt timestamptz(3) NULL DEFAULT now()`, backfilled to `createdAt` on every existing row.
    The default is what keeps every creator that is not a draft creator (bulk sheet `createMany`,
    marketplace import `createInTransaction`, seed, fixtures) making products on sale with no change:
    a draft creator passes `null` explicitly (D11). Server-owned, never input.
  - `madeAsDraft boolean NOT NULL DEFAULT false`, set true only by D11's create. It is what exempts
    rows from before the release and rows from the sheet or a marketplace from the minimum (R13).
  - `draftStep text NULL` — the form step a draft was last left at (Q24), from the form's closed set
    of step keys, written by autosave and cleared at Put on sale.
  - Made nullable: `name`, `slug`, `price`, `description`, `categoryId`, `thumbnail` (`weight` is
    `Float?` already). `weight` keeps `@default(0.5)`: the sheet and marketplace creators rely on it
    today, and a draft creator passes `null` explicitly (D11), so a draft's weight is never a
    default (A3) and no other creator changes. Every existing row keeps its values.
  - Checks: `Product_draft_not_archived` — not (`putOnSaleAt` null and `archivedAt` set);
    `Product_on_sale_has_basics` — `putOnSaleAt` null, or `name`, `slug`, `price`, `categoryId`,
    `thumbnail` all set (true of every row today); `Product_put_on_sale_complete` — not
    `madeAsDraft`, or `putOnSaleAt` null, or additionally `description` not blank and `weight` > 0.
    Photo and stock are child rows a check cannot see; D12 checks them under the row lock.
  - The `Product_type_follows_category` trigger (attributes_brand_parties migration) is made
    null-safe: no category, no type. It fires only on `categoryId` and `productType`, so the backfill
    does not set it off.
  - The price history trigger (`record_product_price`, product_price_history migration) fires on
    `INSERT OR UPDATE OF "price", "putOnSaleAt"` and records only when `putOnSaleAt` is set after the
    statement and was not before, or the price changed while `putOnSaleAt` was set (R7, A6). "On sale"
    here means `putOnSaleAt` set, archived or not, so a price change while archived is recorded as
    today. It stays the one writer of `ProductPriceHistory`.
  - The marketplace fill (`fillFromMarketplace`) adds the on-sale predicate to its `where`, so it can
    never write weight onto a draft (a draft cannot be linked anyway, D6; this is the second lock).

  The migration header says it drops nothing.

- **D3 — The narrowed type.** Prisma's generated `Product` now has nullable money and names, which
  the compiler then reports at every reader; that list is the work list of U2 and U3. Catalog's read
  repository exports `OnSaleProduct` (the generated type with `name`, `slug`, `price`, `categoryId`,
  `thumbnail` non-null) and `toOnSale`, a narrowing that returns `null` for a row that breaks it.
  Single-product reads throw on `null`; list reads drop the row and log it (D5). Every buyer read,
  and every relation include that reaches a buyer (cart lines, wishlist, reviews, order lines,
  channel feed), returns `OnSaleProduct`. A `?? 0` or `?? ""` on a money or name field is a defect;
  `unit/no-money-fallback.test.ts` greps for it in `server/` and `src/`. Outside catalog, 31 files
  include a product relation today (counted 2026-12-13); U3 lists them by domain.

- **D4 — One predicate in three forms, every reader classified.** In `server/catalog/product.visibility.ts`:
  - `ON_SALE` — the Prisma fragment `{ putOnSaleAt: { not: null }, archivedAt: null }`. `AVAILABLE`
    is renamed to it (the name said "available" while meaning "not archived"); every spread moves.
  - `NOT_DRAFT` — `{ putOnSaleAt: { not: null } }`, for reads that see archived rows on purpose but
    never drafts (order history, `checkoutFacts`).
  - `DRAFTS` — `{ putOnSaleAt: null }`, for the seller's Drafts shelf only.
  - `onSaleSql(alias)` — the same as a `Prisma.sql` fragment, for raw SQL.
  - Catalog's read repository: `notOnSaleAmong(ids, db)` replaces `archivedAmong`, returning drafts
    and archived ids alike, for the sale gate (D5) and the attach refusals (D6).
  - `PRODUCT_SHELVES` becomes `on_sale | drafts | archived | all`, where `all` means `NOT_DRAFT`
    (everything a buyer ever could have seen). The UI's Low stock and Sold out stay filters on
    `on_sale`. For release N only, `shelf=available` is accepted as an alias of `on_sale`, so a
    browser still holding N−1's page gets no `400` during the blue-green switch (ADR-0087); N+1
    drops the alias. Its users move in U4: `src/components/product/console/productsList/index.tsx`,
    `src/components/org/console/tabs/AdminOrgProducts.tsx`, `src/app/(org)/org/[orgId]/products/page.tsx`
    and any `ROUTES` link carrying the shelf.

  `tests/unit/product-visibility.test.ts` (the census) changes in three ways: every entry gains a
  class — `on-sale only`, `sees drafts on purpose` (the seller's own lists and detail, SKU and slug
  uniqueness, the bulk sheet's SKU pool, the draft commands, org deletion's count), or `not a draft`
  — and the test fails on an entry without one; `READ_CALL` is widened to raw SQL naming `"Product"`
  (`$queryRaw`, `Prisma.sql`) and to any literal `archivedAt` test outside `product.visibility.ts`,
  each of which must be classified too. Today that adds about 34 files and 79 references (counted
  2026-12-13), of which the deliberate ones keep their reasons. The analytics reads, the dashboard
  counts, the store's counts (`countOnSaleForOrg`), feeds, families (`product-family.repository.ts`),
  readiness (`product-readiness.repository.ts`), the sitemap, search and a sibling's colour choices
  (`getFamilySiblings`) are `on-sale only` (R2, R8).

- **D5 — The sale gate and every quote refuse anything not on sale, before arithmetic (A2).**
  - `assertNotArchived` (`server/catalog/product.sale-gate.ts`) becomes `assertOnSale`, using
    `notOnSaleAmong`, called where it is today from `server/checkout/sale-gates.ts`, with today's
    words: "{name} is no longer available." A buyer never saw a draft's name and the cart keeps no
    copy of one, so a draft's line reads "That item is no longer available" (ux.md, Q29). The order path's own
    refusal after `checkoutFacts` (`server/checkout/pricing.ts`) treats a draft as a missing product.
  - Quote paths read with `NOT_DRAFT` (or `ON_SALE` where they already filter archived) and treat
    a missing row as unavailable, as they treat a deleted product today: `listForPricing`
    (`src/app/api/checkout/promotions/quote/route.ts`, `server/promotions/admin.promotion.service.ts`),
    `checkoutFacts` (`server/checkout/reservation.ts`), `listForStockCheck`
    (`src/app/api/products/check-stock/route.ts`), `listForAllocation`
    (`server/checkout/parcel-preview.service.ts`) and `lowestListPrices`
    (`server/checkout/basket-discounts.ts`). Each returns `OnSaleProduct`, so a null price cannot
    reach arithmetic by construction. The shipping rate quote reads no product (weight comes from
    the request body) and is unchanged.
  - **Cart and wishlist.** In `server/cart/cart.service.ts`, `updateCart` refuses a draft and
    `syncCart` drops it (an archived line stays, as today: Q29), as it drops a line under auction today; wishlist save asks
    `productService.isAvailable` as today, which spreads `ON_SALE`. A cart line made by hand still
    meets the gate at checkout.
  - **List reads filter, never throw.** Search and the store read with `ON_SALE`, cart and wishlist
    with `NOT_DRAFT` (Q29), and each drops any row that does not narrow (D3), logged, so one row the census missed is a missing line,
    not a `500` for the whole page.
  - **The stock hint.** When Put on sale refuses because the seller's pickup address is missing
    (ux.md S3's "no address" hint), its `422` carries a reason key beside the item keys. It ships
    with D12 in U8 (Q29); `check-stock` is a buyer's route and never refuses for an address.

- **D6 — Drafts are refused wherever a product joins another aggregate.** Each picker reads with
  `ON_SALE` (or `NOT_DRAFT` where it shows archived rows on purpose) and each write refuses a draft,
  so a request typed by hand is refused too: bidding with `catalog.assertOnSale(ids, tx)` (D5's gate),
  offers and marketplace matches with `assertNotDraft`, which leaves an archived product joinable as
  today (Q30). The paths: promotion targets (`server/promotions/promotion.service.ts`,
  `targeting.ts`, and `admin.promotion.service.ts`'s picker), a bidding event
  (`server/bidding/bidding.service.ts`), a marketplace link by SKU
  (`server/channels/channel-import.service.ts` via `listWithSku`) or by merge
  (`server/channels/channel-settle.service.ts`, `channel-family.service.ts` via `listForMatching`),
  and the product-merge picker (`ProductRowMenu.tsx`'s source, `listCopyOptions`). The bulk sheet's
  SKU pool (`listLiveSkus`) is the exception: it keeps drafts on purpose (Q10), so a sheet row with a
  draft's SKU updates the draft's fields and leaves it a draft, instead of meeting the `(orgId, sku)`
  unique index as a new row; such a row with a sale price is that row's error, as a markdown is an
  offer (Q30). `Product_put_on_sale_complete` cannot fire from a sheet, whose schema requires a
  description and a weight (Q30). Restrict foreign keys from `PromotionTarget`, `BiddingEvent`,
  `ChannelListing` and `PlatformListing` then guarantee that a draft can always be deleted (D11).

- **D7 — Archive skips drafts.** `archiveProduct` (`admin.product.service.ts`) refuses a draft with
  "A draft is removed, not archived." (never reached from the UI, which offers Remove); `bulkArchiveIn`
  and the team's bulk edit (`product-bulk.service.ts`, `product-team.service.ts`) add `NOT_DRAFT` to
  their statements, so a selection with drafts archives the rest and reports each draft
  `not_found`. `restoreProduct` is untouched: an
  archived product was on sale.

- **D8 — Release N's close.** The worker is restarted on N (hld.md D1). `docs/OPERATIONS.md`
  "Rollback" gains the line: once N+1 has run, roll back no further than N.

### Release N+1 — drafts made

- **D9 — Quiet draft writes (hld.md D3; amends ADR-0065 D3 through ADR-0088).**
  - `shared/quiet-writes.ts` holds an `AsyncLocalStorage` scope, `quietDraftWrites(productId, fn)`.
  - The Prisma client (`server/shared/prisma.ts`) registers a `comments` plugin (`SqlCommenterPlugin`
    in `@prisma/client` 7.10.1: it receives the statement's SQL, runs in the caller's promise chain
    before execution, and covers model queries and `$executeRaw` alike, so the answers function
    `bb_write_answers` is covered too). Inside the scope it **refuses before execution**: it reads the
    statement's written table and throws, rejecting the query, unless the table is in `QUIET_TABLES`
    (`Product`, `ProductMedia`, `ProductStock`, `ProductValue`, `ProductValueSet`) or the statement
    is an `INSERT` into `MediaAsset` (a new upload; an asset may be shared with a product on sale, so
    no `UPDATE` of one is ever quiet). Otherwise it adds `quiet='draft'`. Of the answer functions only `bb_write_answers`
    is quiet, and a statement with no rendered SQL is refused (Q31).
  - The refusal sits in the plugin, not in `noteStatement`, because `noteStatement`
    (`server/shared/table-writes.ts`) returns early when nothing listens (the worker, scripts) and the
    query event fires only after a statement has run. `noteStatement` reads the tag only to skip
    clearing: a tagged statement clears nothing.
  - A refused command (a family change writes `ProductFamily`, a brand correction fans out) rolls
    back and retries once outside the scope, loud.
  - Inside the scope every `Product` write carries `putOnSaleAt IS NULL` in its `where` and every
    child write is preceded by D11's draft lock, so no statement in it can touch a product on sale.
  - Tests: an integration test proves a tagged autosave clears no cached read and an untagged save
    clears them as today; a second proves that, with no listener attached, a statement inside the
    scope on another table, and an `UPDATE` of `MediaAsset`, is refused before it runs; a unit test
    mutation-checks the table parse.

- **D10 — The draft input schema.** `lib/validation/schemas/product-draft.schema.ts`: every
  field of `product.schema.ts` optional with the same limits, plus `seenVersion` (int ≥ 0),
  `activeSeconds` (int 0–900 per call), `draftStep` (the form's step keys, a closed set) and
  `stepChanged` (boolean, D15). It is `.strict()`: `slug`, `putOnSaleAt`, `madeAsDraft`, `version`,
  `thumbnail` and every server-owned field of Invariant 4 are refused, not ignored. Money is rupees
  as typed and becomes paise through `moneyToPaise` as today. Create and patch share it (Invariant
  4's symmetry). A refused field — including a SKU already used in the shop, found by the unique
  index — is returned in the error envelope's field map (ADR-0013) and writes nothing, which is what
  puts the reason under the field (R15) and lets the device resend the rest at once.

- **D11 — Draft commands on catalog's one repository.** In `product.repository.ts`, each in its own
  transaction and, except `putOnSale`, inside D9's scope:
  - `createDraft(orgId, fields, madeAs, editor)` — inserts with `putOnSaleAt: null`,
    `madeAsDraft: true`, `weight: null` unless given, no slug; the first change makes it (R1, A10).
    From "Copy from", it copies `getCopySource`'s fields and the answers (copy-product R2), no photos.
  - `lockDraft(tx, id, orgId)` — `SELECT … FOR UPDATE` where `putOnSaleAt IS NULL`; `null` means
    gone or on sale, which the caller words (ux.md S2 Refused).
  - `patchDraft(id, orgId, seenVersion, fields, editor)` — compare-and-set on `version`, changed
    fields only, bumps `version` and returns it with `lastEditedAt`; the device adopts it, so its own
    saves never conflict (product-form Q35 as amended). A refusal returns `versionConflict`'s answer
    (who and when, product-form D7) and the newer copy. Media changes go through today's
    `mediaWrite`; the cover resolver sets `thumbnail` as it does now.
  - `removeDraft(id, orgId)` — deletes where `putOnSaleAt IS NULL`; zero rows is "already removed"
    (treated as success, ux.md S5 Stale) or "on sale" (refused, worded). Children cascade as their
    foreign keys do today (`ProductMedia`, `ProductStock`, `ProductValue`, `ProductPriceHistory`,
    which a draft never has); `MediaAsset` is Restrict-held from `ProductMedia`'s side only, so photos
    stay in the library (R9, Q3).
  - `putOnSale(id, orgId, seenVersion, editor)` — D12.

  The admin service and `product-team.service.ts` call the same commands; the PATCH route for a
  product on sale refuses a draft (D13).

- **D12 — Put on sale (hld.md D2).** One transaction: `lockDraft`; compare `seenVersion`; read the
  minimum through `saleMinimum(product, stockRows)` (`catalog/product.sale-minimum.ts`, pure,
  shared with the list rows' "things left"): a cover photo (`thumbnail`), name, category, price,
  at least one `ProductStock` row (zero allowed, Q2), `weight` > 0 entered (never a default; null is
  missing), description not blank. Missing → `422` with the missing item keys in programme Q12's
  order, which the device turns into ux.md S3. Complete → the slug from the name through
  `slugCandidates`, `putOnSaleAt = now()`, `draftStep = null`, `version + 1`, `lastEditedBy`. A slug
  unique violation aborts the transaction, so the retry re-runs the whole transaction (lock again,
  check again, next candidate), at most as often as `createProduct` retries today. The trigger
  records the price (D2). These statements run outside D9's scope, so they clear the cached reads of
  the product as a loud save does, and the command clears each table of `QUIET_TABLES` by name, so
  no cached read of a child table alone is left stale. After commit: `askCompleteness`, the
  stock-changed job, and D14's measure. A team Put on sale goes through `product-team.service.ts`'s
  `record` with the reason, so history reads "Bhendi-Bazaar.Com team put this on sale · {reason}"
  (A9). Marketplace choice and per-channel publish jobs are sale-preview's (Q21) and are not
  enqueued here.

- **D13 — Routes (hld.md D13, as amended by Q22).** All org routes go in `ORG_ROUTE_FEATURES`
  (`server/subscriptions/feature-registry.ts`) as `{ core: FREE }` — drafts are how every product is
  made, not the AI listing feature — and are guarded and parsed as `src/app/api/CLAUDE.md` says:
  - `POST /api/org/[orgId]/products/drafts` — create from the first change (`copyFrom` optional).
  - `PATCH /api/org/[orgId]/products/[id]/draft` — autosave.
  - `POST /api/org/[orgId]/products/[id]/put-on-sale` — Put on sale.
  - `DELETE /api/org/[orgId]/products/[id]/draft` — remove.
  - The admin's twins under `/api/admin/products/[id]/…` and `/api/admin/orgs/[id]/products/drafts`
    (the segment is `[id]`, as the existing `src/app/api/admin/orgs/[id]/` folder names it; Next.js
    refuses two slug names at one level), guarded as today's admin product routes. ADR-0063's
    registry excludes `/api/admin`, so they need no entry there.

  The existing `POST /api/org/[orgId]/products` is retired in N+1 (Q23): the form was its only
  caller, and keeping it would leave a second way onto sale that skips the minimum. `PATCH
  /api/org/[orgId]/products/[id]` refuses a draft ("Use the draft save"), so a product on sale and a
  draft never share a save path. The media confirm route and `media-asset.service.ts`'s confirm take
  an optional `draftId` and, when given, run inside D9's scope.

- **D14 — The measure row (hld.md D14, R12, A11) [MIGRATION].** A `ProductMeasure` table owned by
  listing (`listing/product-measure.repository.ts`), keyed by `productId` with **no foreign
  key**, `orgId` beside it: `madeAs` (closed set `FORM`, `COPY`, `TEAM`, `CHAT`, `BULK`,
  `SPREADSHEET`, `MARKETPLACE`, `BEFORE_DRAFTS`, declared once in `product-measure.types.ts`),
  `startedAt`, `qualifiedAt`, `putOnSaleAt`, `removedAt`, `activeSeconds`, `assistantWaitMs`,
  `suggestionAsked`, `suggestionApplied`, `suggestedKept`, `suggestedEdited`, `suggestedCleared`,
  `questionsAsked`, `answeredBySeller`, `answeredByCopy`, `answeredByAssistant`. Later parts add
  their own columns (bulk-photo-drop, listing-chat). Written through `productMeasureService`
  (listing's public surface; catalog already imports listing's) after each draft command commits,
  never inside it and never failing it: a failure is logged. `activeSeconds` is the device's count
  (D17) summed by `+=`, capped per call by D10. "Qualified" is set once when the draft first holds a
  photo and one more field. The questions share at Put on sale comes from listing's
  `filterQuestions` (`server/listing/form-channels.ts`) against the product's answers and their
  `ORIGIN`. A product on sale before the release gets a row with `BEFORE_DRAFTS` at its first save.
  Spreadsheet and marketplace creations write a row with their `madeAs`. `madeAs` is also what the
  Drafts list reads for the team label (D16), through the same service.
  **The saved query** is `queries/ai-listing-measures.sql` (programme Q25), one CTE per
  measure M1–M3, M5, M8 (the others join later parts' tables and are added by them), each with its
  population, numerator, denominator and window as spec.md defines, and the run length (programme
  Q33); `docs/OPERATIONS.md` gains how to run it read-only.

- **D15 — Autosave cadence and its budget (hld.md D3).** The device sends changed fields when a
  field loses focus, when the step changes, or after 3 seconds without typing, never per keystroke,
  one request in flight at a time (later changes coalesce). A busy seller makes at most about 10
  saves a minute. Each costs at most 4 data statements (lock, update, answers function, cover
  resolve) plus `BEGIN`, `COMMIT` and the measure row's write after commit: 7 round trips, about 70
  a seller-minute, none clearing the cache. `tests/integration/db-ops-budget.test.ts` gains "one
  draft autosave stays within 7 statements" and "an autosave clears no cached read". Drafts
  enqueue no stock-changed job and ask for completeness only on a step change (`stepChanged`, D10).

- **D16 — Lists, counts and home.** The Drafts shelf reads `DRAFTS` ordered by `lastEditedAt` desc
  (a photo-only save moves it, which `updatedAt` misses), with each row's `saleMinimum` result (from
  the row and a `_count` of stock rows), its first photo, and whether it was made by the team, read
  from the measure's `madeAs` (D14) — `teamEditedAt` is cleared by the shop's next save, so it cannot
  hold the label. Shelf counts (`getStats`) split on sale, drafts and archived; the store's and the
  platform's counts read `ON_SALE` (D4). Home's "drafts to finish" and "{n} on sale · {m} drafts"
  come from the same stats. The setup list's "Add your first product"
  (`src/components/org/home/setup-list.tsx`, `setupApiClient.ts`, and the server read behind it) is
  done when the org has one product with `putOnSaleAt` set (R18, Q12), and the toast "Product added
  · {n} of 5 done" fires on Put on sale.

- **D17 — The device side.** A hook `useDraftAutosave` (`src/components/shared/forms/product/`)
  holds the pending changes, the version, the step and the save line's state. Its offline queue is a
  new IndexedDB store, `lib/offline/draft-store.ts`, on the browser's own IndexedDB API (no
  package), keyed by draft id and holding pending field changes and the photos waiting to upload as
  `Blob`s; `useFormPersist` is localStorage, which holds no `Blob` and about 5 MB, so it cannot.
  Typing and photos survive a closed tab. A Put on sale tapped offline is queued and sent on
  reconnect; leaving the draft before then cancels it (Q16). `useActiveSeconds` counts seconds with
  the page visible and an input event in the last 30 seconds (hld.md D14) and hands the count to the
  next autosave or command, then resets. Conflicts use `useEditRebase` as today (product-form Q11)
  to re-apply the seller's own changes and mark them "Your change". The old device draft
  (`useFormPersist`'s create key, localStorage) is read once by `useCarryOnNotice` (S8, Q11) and, on
  Carry on, sent as `POST …/drafts` with `madeAs: FORM`. Opening a draft on any device goes to its
  `draftStep` (Q15, Q24).

## Hazards
- **H1 — A reader missed by the census shows a draft to a buyer.** Answered by D4 (census classes,
  raw SQL widened), D3 (narrowed type makes a null price a compile error), and D5 (the gate refuses
  at checkout whatever a read showed; list reads drop what does not narrow).
- **H2 — A rollback to code before N serves drafts.** Answered by D8 and Q9: only N or later after N+1.
- **H3 — Autosave empties the storefront cache.** Answered by D9 and D15's budget test.
- **H4 — A quiet write silences a change to a product on sale.** Answered by D9 (predicate on every
  write, table list checked before execution, `MediaAsset` insert only) and its refusal test.
- **H5 — `product.repository.ts` grows past its pin.** Answered by D1: each unit that adds to it
  moves reads out in the same commit.
- **H6 — A Put on sale fires twice (double tap, retry after timeout).** Answered by D12: the second
  finds `putOnSaleAt` set under the lock and returns "This is already on sale." (ux.md S4 Refused).
- **H7 — Blue-green serves N−1's page against N's API.** Answered by D4's one-release shelf alias.

## Packages
None. Prisma's `comments` plugin is part of `@prisma/client` 7.10.1, already installed; the offline
store uses the browser's IndexedDB API directly.

## UI approach
Screens, states and words are ux.md's (S1–S9); this says how they are built. Rules:
[src/components/CLAUDE.md](../../../../src/components/CLAUDE.md).
- **Per form factor (ADR-0050).** Phone first: the form keeps today's one step per screen with the
  sticky bar; the save line sits above Put on sale / Next in that bar. S3 and S5 are bottom sheets
  through `HandoffSheet` (today's delete sheet). The Drafts tab is a `ResourceList` with Continue as
  a full-width row action. `md:` the steps become the left rail with the save line under the title;
  the Drafts tab a table (photo, name, things left, changed, Continue); sheets become centred dialogs
  as `HandoffSheet` already does. `lg:` form and `BuyerPreview` side by side, as product-form Q19.
- **Rendering.** `products/page.tsx`, `products/[id]/page.tsx` and the shop home stay server
  components reading through the data-access layer (`src/data-access-layer/`), which gains the
  drafts shelf and counts. The form (`ProductStepsForm`, client today) is the leaf that saves.
  `products/new/page.tsx` renders the form with no product; the first change calls create and
  replaces the URL with `…/[id]/edit` without a navigation (`history.replaceState`).
- **Behaviour.** `productsApiClient.ts` gains `createDraft`, `saveDraft`, `putOnSale`,
  `removeDraft` and loses `createProduct` (Q23); the admin client gains the twins. `useDraftAutosave`
  calls `saveDraft` (D17); Put on sale and Remove use `useMutation`. Components receive
  `ProductDraftDTO` and `DraftRowDTO` (contract below), never Prisma types.
- **Surfaces.** Existing primitives only: `HandoffSheet`, `ResourceList`, `Badge` (Draft / On sale),
  `ErrorState`, the form's step chips, toasts. No new token. Copy lives in `product-copy.ts`,
  `console-copy.ts` and `home-copy.ts`; Q19's rename ("Bhendi Bazaar team" → "Bhendi-Bazaar.Com
  team") is made in those modules and `TeamBanner.tsx`'s copy.

## Gates touched
- `one-repository`: no new writer of `Product`; `ProductMeasure` gets its one repository.
- `file-size`: U1 and U8 each lower `product.repository.ts`'s pin in their own commit (D1);
  `product-lookup.repository.ts` stays under 25 KB.
- `product-visibility` census: widened and classed (D4); every moved read keeps its note.
- `module-boundaries`: listing's `PUBLIC_SURFACE` gains `product-measure.service` and
  `product-measure.types`; catalog's gains `product.sale-minimum`.
- `route-reachability` and `portal-boundary`: four org routes and their admin twins, each with its
  `*ApiClient` caller and guard; the retired create route leaves; `feature-registry` entries (D13).
  No ADR-0063 entry: its registry excludes `/api/admin`, and the org routes are classified by the
  feature registry.
- `overlay-surfaces`: S3 and S5 are `HandoffSheet`s, already allowed for the form and list.
- `vocabulary` / copy scan (ADR-0067): every new string in a copy module; links through `ROUTES`.
- `docs-integrity`: CLAUDE.md's Invariant 4 names `slug` as generated at creation; U8 rewords it to
  "at Put on sale" and adds `putOnSaleAt` and `madeAsDraft` to its server-owned fields, with
  `docs/CONVENTIONS.md`'s ADR-0088 line, when ADR-0088 is accepted (hld.md D1).

## Data model
- [MIGRATION] release N (U2): `Product.putOnSaleAt`, `Product.madeAsDraft`, `Product.draftStep`;
  `name`, `slug`, `price`, `description`, `categoryId`, `thumbnail` nullable; three checks; trigger
  changes (price history, type follows category). Drops nothing.
- [MIGRATION] release N+1 (U9): `ProductMeasure` and the `MeasureMadeAs` enum, index `(orgId, startedAt)`.

## API / contract changes
[CONTRACT] `docs/contracts/catalog.md` gains `ProductDraftDTO` (the form's product with `version`,
`draftStep`, `putOnSaleAt` null, nullable fields), `DraftRowDTO` (id, name or null, cover, things
left as item keys, changed at, made by team), `PutOnSaleResult` (`onSale` with the product, or
`missing` with item keys and an optional reason key), and the four routes' bodies and refusals.
`ProductShelf` changes values (D4); the retired create route is removed. `docs/contracts/listing.md`
gains `ProductMeasure`'s write shape (internal, documented for later parts).

## Test plan
Cross-referenced to docs/TESTING.md. Each test name carries its A or R id. Release N's tests make
drafts with a fixture helper, `helpers/draft-fixture.ts`, that inserts a row with `putOnSaleAt`
null through the test database, since `createDraft` arrives only in U8.
- **Unit:** census classes and raw-SQL widening (A2); `saleMinimum` per missing item and zero
  stock (A3, A5); the `?? 0` scan (D3); the plugin's table parse and refusal, mutation-tested (D9);
  draft schema refuses server-owned fields and accepts only known step keys (D10); `useActiveSeconds`
  30-second rule with fake timers (A11).
- **Integration (disposable database):**
  - Release N: a draft absent from search, category, store, by slug, feed, siblings; `updateCart`
    refuses and `syncCart` drops a draft; wishlist, promotion target, bidding event, SKU link, merge
    refused; checkout refuses a hand-made line (A2); a list read with a row that does not narrow
    returns the rest (D5); the three checks refuse a
    bad row; a row from before the release with no weight and an empty description saves (A12);
    sheet row on sale, a sheet row with a draft's SKU updates the draft and leaves it a draft,
    marketplace import on sale (A13); `shelf=available` still answers (H7).
  - Release N+1: member A's draft read and continued by member B, opening at A's `draftStep` (A1);
    a duplicate SKU in an autosave is a field error and writes nothing (R15); Put on sale with weight
    missing → `422` with `weight` (A3); no pickup address → the stock hint's reason key (S3,
    Q29); complete → slug from the latest name, one price-history row
    after three renames and five price changes (A4, A6); zero stock works (A5); remove keeps assets
    and the measure row (A7); two versions → conflict naming who (A15); team Put on sale writes
    history (A9); copy with no change makes nothing, one change makes a draft with no photos (A10);
    measure row for A11's timeline; the on-sale `PATCH` route refuses a draft (D13); the setup
    list's server read is done only after Put on sale (R18); autosave budget and no cache clear
    (D15); the quiet scope refuses another table with no listener (D9).
- **Component:** save line states; S3 lists and focuses; offline queue replays field changes and
  photos (A14); an offline Put on sale sends on reconnect and is cancelled by leaving (Q16); conflict
  marks (A15); Drafts row "2 things left"; home "3 drafts to finish" (A16); Carry on (A17).
- **Verified manually at 360px, 768px, 1280px:** A1 (phone then computer), A8, A14 on a throttled
  connection, every ux.md state row reachable.

## Delivery
Release N (U1–U6) ships alone and makes no draft. Release N+1 is U7–U11.
1. **U1 — independent.** Move the lookups to `product-lookup.repository.ts`; lower the pin; move
   census entries (D1). No behaviour. Files: `server/catalog/product.repository.ts`,
   `catalog/product-lookup.repository.ts` (new), their callers in `server/catalog/` and
   `server/channels/`, `tests/unit/file-size.test.ts`, `tests/unit/product-visibility.test.ts`.
2. **U2 — after U1. [MIGRATION]** Columns, checks, triggers, the narrowed type and catalog's own
   readers, the `?? 0` scan (D2, D3). Closes A12, A13's on-sale half. Files: `prisma/schema.prisma`,
   `prisma/migrations/<new>/migration.sql` (header cites ADR-0088), `server/catalog/product.read.repository.ts`,
   `server/catalog/product.repository.ts`, `server/catalog/product.types.ts`,
   `server/catalog/product.service.ts`, the other `server/catalog/` files `tsc` names,
   `unit/no-money-fallback.test.ts` (new), `helpers/draft-fixture.ts` (new).
3. **U3 — after U2.** The narrowed type in the other domains: the 31 files outside catalog that
   include a product (D3), by domain — checkout and cart (`server/checkout/order.repository.ts`,
   `server/cart/cart.repository.ts`, `server/cart/admin.cart.repository.ts`), promotions
   (`promotion.repository.ts`, `price-context.ts`, `promotion.types.ts`, `admin.promotion.service.ts`),
   bidding, channels, listing, wishlist, payouts, analytics, content, and
   `src/data-access-layer/`, `src/domain/product.ts`. No behaviour. Files: those named.
4. **U4 — after U3.** Predicate's three forms, shelves and their alias, every reader classified,
   census widened (D4). Behaviour: shelves. Closes R8's counts, A2's reads. Files:
   `server/catalog/product.visibility.ts`, `server/catalog/product.read.repository.ts`,
   `catalog/product-lookup.repository.ts`, the 34 files the census lists,
   `tests/unit/product-visibility.test.ts`, `src/lib/validation/schemas/product-list.schema.ts`,
   `src/components/product/console/productsList/index.tsx`,
   `src/components/org/console/tabs/AdminOrgProducts.tsx`, `src/app/(org)/org/[orgId]/products/page.tsx`.
5. **U5 — after U4.** Buyer gates: sale gate, quotes, cart, list reads filtering (D5); the stock
   hint moved to U8 (Q29). Closes A2's checkout half. Files: `server/catalog/product.sale-gate.ts`,
   `server/checkout/sale-gates.ts`, `server/checkout/pricing.ts`, `server/checkout/reservation.ts`,
   `server/checkout/basket-discounts.ts`, `server/checkout/parcel-preview.service.ts`,
   `src/app/api/checkout/promotions/quote/route.ts`, `src/app/api/products/check-stock/route.ts`,
   `server/cart/cart.service.ts`, `server/wishlist/wishlist.repository.ts`, integration tests.
6. **U6 — after U5.** Attach refusals, the sheet's SKU pool, archive skipping drafts, the rollback
   line (D6–D8). Closes A2's attach half, A13. Files: `server/promotions/promotion.service.ts`,
   `server/promotions/targeting.ts`, `server/promotions/admin.promotion.service.ts`,
   `server/bidding/bidding.service.ts`, `server/channels/channel-import.service.ts`,
   `server/channels/channel-settle.service.ts`, `server/channels/channel-family.service.ts`,
   `src/components/product/console/productsList/components/ProductRowMenu.tsx`,
   `server/catalog/admin.product.service.ts`, `server/catalog/product-bulk.service.ts`,
   `server/catalog/product-team.service.ts`, `server/catalog/bulk/bulk-product.service.ts`,
   `docs/OPERATIONS.md`, integration tests.
7. **U7 — after U6 (release N+1 starts).** Quiet scope: ALS, the plugin's refusal and tag,
   `noteStatement`, tests (D9). Files: `shared/quiet-writes.ts` (new), `server/shared/prisma.ts`,
   `server/shared/table-writes.ts`, `tests/integration/db-ops-budget.test.ts`,
   `tests/integration/read-cache-tables.test.ts`.
8. **U8 — after U7. [CONTRACT]** Draft schema, commands with the second read move, Put on sale,
   routes, the retired create route, media confirm, team path, feature registry, Invariant 4's
   wording (D1, D10–D13). Behaviour: drafts exist through the API. Closes A3–A7, A9, A10, A15, R15
   server side. Files: `lib/validation/schemas/product-draft.schema.ts` (new),
   `server/catalog/product.repository.ts`, `catalog/product-lookup.repository.ts`,
   `catalog/product.sale-minimum.ts` (new), `server/catalog/admin.product.service.ts`,
   `server/catalog/product-team.service.ts`, `server/catalog/media-asset.service.ts`, the media
   confirm route, four `src/app/api/org/[orgId]/products/…` routes and the admin twins,
   `src/app/api/org/[orgId]/products/route.ts` (POST removed), `server/subscriptions/feature-registry.ts`,
   `docs/contracts/catalog.md`, `tests/unit/file-size.test.ts`, `CLAUDE.md`, `docs/CONVENTIONS.md`.
9. **U9 — after U8. [MIGRATION]** `ProductMeasure`, its service and the saved query (D14). Closes
   A11, R12. Files: `prisma/schema.prisma`, migration, `listing/product-measure.repository.ts`,
   `listing/product-measure.service.ts`, `listing/product-measure.types.ts` (new),
   `server/catalog/admin.product.service.ts`, `server/catalog/bulk/bulk-product.service.ts`,
   `server/channels/channel-settle.service.ts`, `queries/ai-listing-measures.sql` (new),
   `docs/OPERATIONS.md`, `docs/contracts/listing.md`, `tests/unit/module-boundaries.test.ts`.
10. **U10 — after U8.** The form on a draft: autosave hook, offline store, active seconds, save
    line, conflict, Put on sale, S3, S4 changes, S5, opening at the step (D15, D17; ux.md S2–S5).
    Closes A1, A3, A5, A14, A15 on screen, Q16. Files: `src/components/shared/forms/product/index.tsx`,
    `ProductStepsForm.tsx`, `useDraftAutosave.ts`, `useActiveSeconds.ts`, `SaveLine.tsx`,
    `AlmostThereSheet.tsx` (new), `lib/offline/draft-store.ts` (new), `product-copy.ts`,
    `useEditRebase.ts`, `src/components/product/console/productsApiClient.ts`,
    `src/components/product/console/useProducts.ts`, `src/components/product/console/productAdd/`,
    `src/app/(org)/org/[orgId]/products/new/page.tsx`.
11. **U11 — after U9, U10.** Drafts tab, renamed tabs and badge, the draft's page, home line, setup
    list, Carry on, admin tab, Q19's rename, the shelf alias dropped (D4, D16; ux.md S1, S6–S9).
    Closes A16, A17, R8, R18. Files: `src/components/product/console/productsList/`,
    `ProductsView.tsx`, `console-copy.ts`, `src/app/(org)/org/[orgId]/products/page.tsx`,
    `src/app/(org)/org/[orgId]/products/[id]/page.tsx`, `src/components/org/home/setup-list.tsx`,
    `home-copy.ts`, `setupApiClient.ts`, the setup list's server read,
    `src/components/shared/forms/product/DraftNotice.tsx`, `TeamBanner.tsx`,
    `src/data-access-layer/admin/products.dal.ts`, the admin products list.

## Open questions
None. Every Q in decisions.md is decided or parked; programme Q8 is parked behind Q46's settings
module, which this part does not need.
