# TRD — sale-preview

- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** channels (starting a listing at Put on sale, "Where it will sell"), catalog (Put on sale's channels), listing (readiness per channel)
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-14
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [ux.md](ux.md) (signed off 2026-12-13),
  [../hld.md](../hld.md) D2, D9, D13, [../decisions.md](../decisions.md),
  [../listing-drafts/trd.md](../listing-drafts/trd.md), [../ai-listing-assist/trd.md](../ai-listing-assist/trd.md),
  [../bulk-photo-drop/trd.md](../bulk-photo-drop/trd.md), [../listing-chat/trd.md](../listing-chat/trd.md),
  ADR-0038, ADR-0053, ADR-0088. Reviewed 2026-12-14.

> Technical approach and decisions. No code — references to existing code only, to justify a decision.
> New files are named without their top folder (`server/`, `src/`, `tests/`, `scripts/`), as they do
> not exist yet; existing files carry their full path. Builds on the four parts before it and is
> built after them (programme Q1); it also completes what bulk-photo-drop (its Q18) and listing-chat
> (its Q17) left to it (Q15, Q16).

## Approach
Per-channel publish at Put on sale is built once, here, and every way onto sale uses it (hld.md D2):
the form, the chat, the bulk selection, and adding a marketplace later to a product already on sale.
It is today's "Put on Amazon" machinery, not a new one: Put on sale carries the marketplaces the
seller ticked, and in its own transaction enqueues one job that, for each, makes the listing draft
(`listingCreateService.startDraft`), claims it and enqueues today's publish job. The marketplace is
called only by that job, outside every transaction; its refusal is recorded on the listing as today
and can never undo the sale. "Where it will sell" is one read that joins readiness per channel
(listing), whether a listing can be made from here (the provider's `listingRules.canCreate`), the
family rule, the Channels plan, and the shop's feeds. The preview is the form's existing
`BuyerPreview` (Q1).

## Prior art
- **Shopify's sales channels** on a product ("Publishing: Online Store, Google & YouTube, Facebook &
  Instagram") with per-channel availability shown and a channel's errors on the product: one product,
  many places, each with its own state. Followed (P3, P7); the shop's own store is always on, as
  Shopify's Online Store is.
- **The outbox pattern** (a job row written in the business transaction, the external call after):
  followed through ADR-0038 — the sale and the job commit together, the marketplace is called after.
- **Our own channel-listings and listing-create** (`server/channels/listing-create.service.ts`,
  `listing-publish.service.ts`): the claim on `PlatformListing`, check-only before a new page, the
  publish job, refusals as `ListingIssue`s. Followed exactly; the one addition is a create mode that
  asks the seller only when the marketplace has pages like this (Q9, D3).

## Technical decisions
- **D1 — "Where it will sell" (R3–R5, R11; Q3, Q7, Q13, Q17; ADR-0053) [CONTRACT].**
  `channels/sell-places.service.ts` (new) returns `SellPlacesDTO` for a product:
  - Bhendi-Bazaar.Com, always on.
  - Each connected marketplace, from `platformListingService.summaries` (its `ensure` is skipped for a
    draft, which has no listing to make, hld.md D1), with a state: `READY` (listing's channel
    readiness has nothing missing), `NEEDS` (with the top missing facts, worded as readiness words
    them, A3), or a hard reason from a closed set — `MADE_IN_HUB` (Flipkart,
    `providerFor(channel).listingRules.canCreate` false, Q7), `FAMILY` (Q13: "Lists with its
    family"), `NO_CATEGORY` (its category has no marketplace type), `LOCKED` (no Channels plan, Q3),
    `RECONNECT` (the connection has lapsed, P3 Terminal), `UNREAD` (its state couldn't be read just
    now, P3 Retryable; the other rows still return). None is hidden (ADR-0053). A marketplace that
    cannot be connected today (Meesho) is not listed (Q7).
  - **Ticking (Q17, ADR-0053).** Only `READY` rows are ticked by default. A `NEEDS` row opens P4 and
    is not ticked from P3 (the signed-off R4, A3). Nothing refuses a publish because of readiness:
    the server never drops a channel for `NEEDS` (D2), and once the product is on sale the seller can
    send it from its listing screen as today, where Amazon's check-only answer decides.
  - Each feed the shop has turned on (Google, Meta) — the shop is among
    `shopfrontFeedService.orgsSellingOn(channel)` — as "included with your setting" (A4; Q5 parks
    per-product choice), and for this product, whether it is in the feed and why not, from
    `shopfront-feed.ts`'s pure `categoryFor` and `isBuyable` and a photo (P3 Partial's "Not in
    Google's feed: {why}"). A feed off in the shop's settings is listed as "Off in your shop's
    settings" (P7).
  - The count of fields still marked as suggested (`suggestionMarks`, ai-listing-assist D15) for R11.

  Routes: `GET /api/org/[orgId]/products/[id]/sell-places` for the product as saved, and `POST
  …/sell-places/preview` with the device's unsaved values (Q12), parsed by
  `lib/validation/schemas/sell-places.schema.ts` (new, `.strict()`) and read through
  `channelReadinessService.forUnsaved`, as today's `POST /products/readiness`; both `{ core: FREE }`
  (reads, no marketplace call), with admin twins. The device asks again when the draft's version
  changes, at most once in 5 seconds; a read is at most 8 statements (`db-ops-budget`).

- **D2 — Put on sale carries the marketplaces (R5, R7; hld.md D2) [CONTRACT].** The domains keep
  their one-way imports: channels imports catalog and listing, never the reverse
  (`server/shared/jobs/stock-changed.job.ts`'s rule). So the choice is composed where both may be
  called:
  - **Put on sale's route** (listing-drafts' org route and its admin twin) parses its own body with
    `lib/validation/schemas/put-on-sale.schema.ts` (new, `.strict()`: `seenVersion` and `channels`,
    a subset of `MARKETPLACE_CHANNELS` from `server/shared/channels.ts`) — not the draft schema, which
    autosave shares. With a non-empty list it first calls `sellPlacesService.keep(orgId, productIds,
    channels)`, which drops only a channel with a hard reason (`MADE_IN_HUB`, `FAMILY`,
    `NO_CATEGORY`, `LOCKED`, `RECONNECT`) and reports it; `NEEDS` is never dropped (ADR-0053).
  - **catalog's `putOnSale`** (listing-drafts D12) gains `startListings`: the kept channels, which it
    enqueues as one job, `channels.start-listings` (`{ orgId, productId, channels }`), inside its
    transaction, through the shared job seam as it enqueues the stock-changed job
    (`shared/jobs/start-listings.job.ts`, new). Catalog never reads channels; the job is the
    authority and checks everything again (D3). A team Put on sale (`product-team.service.ts`) takes
    the same list.
  - The button names the places ("Put on sale · Bhendi-Bazaar.Com and Amazon", Q14), so the tap is
    the confirmation; the result (`PutOnSaleResult.onSale`) gains `channels`: each kept, or dropped
    with its reason.

  The keep is read before the sale's transaction, not under its lock; a channel that changed in that
  moment is caught by the job.

- **D3 — Starting each listing (R7, R8; Q9, Q14; H2) — the job.** One job for all the ticked
  channels of a product, departing from hld.md D2's "a publish job per channel" only in that it fans
  out to them: the handler (`server/channels/channels.jobs.ts`) begins with `lockedSkip` (a shop
  that lost the plan after queueing ends with a skip, as every channels job does), then for each
  channel, separately, with its errors caught and logged so one channel never blocks another:
  1. `listingCreateService.startForSale(orgId, productId, channel)` (new; `startDraft`'s checks,
     returning a result instead of throwing): a `PlatformListing` already sent, or sending or checking,
     is left alone (`already`); one that exists but was never sent — a draft from an earlier "Put on
     Amazon", or this job's own redelivery after step 1 — is used as it is; otherwise
     `platformListingRepository.createDraft` (an upsert) makes one with `CREATE_MODE.CHOOSE`
     (`server/channels/platform-listing.types.ts`; the column is text, so no migration). A hard reason
     found now (plan, made in hub, family, category, a mirror already there) returns it.
  2. `listingPublishService.publishProducts(orgId, channel, [productId])`, today's send with no
     review: it claims every waiting field at the version read and enqueues `publishListingSpec` in
     one transaction; a row already claimed is skipped. A redelivery of the whole job therefore sends
     nothing twice and misses nothing.
  The handler never writes `Product` (H1), and what each channel came to is the listing's own state,
  read by P6 and P7 (a channel that started nothing reads "Not on Amazon yet · Add it").

  **`CHOOSE` in the send path** (`listingCreateService.send`). Every branch for a new page keys on
  `CREATE_MODE.NEW` (`followCategory`, `inputFor`, the no-category refusal, check-only), so a `CHOOSE`
  row is settled first, before `followCategory`: `findPages` (today's call); none found →
  `platformListingRepository.setCreateMode(id, NEW, onlyIf: CHOOSE)` (new, guarded) and the row,
  re-read, goes on as `NEW` — fields, preview and all; found → `refuse(row, [pages_found], { ticket:
  false })`, raising no requests ticket and making no listing. `listingStatus`
  (`server/channels/listing-plan.ts`) gains the state `CHOOSE_PAGE`, worded in
  `src/components/channel/platform-listing-copy.ts` as "Amazon has pages like this — choose one or make
  a new page." (P6, P7), never "Needs attention"; **Choose** opens today's create flow at that choice,
  and choosing sets the mode to `OFFER` or `NEW` and sends as today (Q9). A missing category or
  barcode stops as today's send stops, on its build gaps (Q14). Retries, refusals and the daily pass
  are today's; the product stays on sale whatever the marketplace answers (A6, hld.md D2).

- **D4 — Adding a marketplace later (R9, A8; Q2).** On a product on sale, P7's "Where it's selling"
  uses D1's read; **Add it** on a `READY` row calls `POST /api/org/[orgId]/products/[id]/sell-places`
  with `channels` (`sell-places.schema.ts`), which keeps as D2 does and enqueues the same job through
  channels' own service; `{ feature: CHANNELS }`, since only a marketplace is added. On a `NEEDS` row,
  **Add it** opens P4 with **Open its listing** (today's flow). Its admin twin acts for the shop.

- **D5 — The bulk selection, completed (R10, A9; Q15; bulk-photo-drop D9, Q18).** bulk-photo-drop's
  `POST …/listing-batches/[id]/put-on-sale` gains `channels` (the marketplaces the seller leaves
  ticked in B7); its route calls `sellPlacesService.keep` per product and passes each product's kept
  list to listing's batch service, which passes it to `putOnSale` — listing never imports channels.
  A read, `GET …/listing-batches/[id]/put-on-sale/preview?ids=`, returns B7's counts per channel
  from D1 for each product, composed in the same route layer. Each product gets the chosen channels
  that are `READY` for it, so no per-product choice is asked. B7's signed-off words return
  (bulk-photo-drop ux.md's "Changes after sign-off" are retired in the same unit).

- **D6 — The chat's marketplaces, completed (listing-chat Q17; Q16).** listing-chat's C8 on a product
  on sale saves its answers through the chat's set, then its route calls D4's channels service for
  the marketplace it named, so **Save and send to {marketplace}** returns with its signed-off words. A
  marketplace's refusal of a listing opens the chat's card on the refused fact:
  `platformListingService.complaint` already maps a refusal to its issues, and each issue's `field`
  is mapped to a fact key through listing's channel map; an issue with no fact opens the listing
  screen instead. When the answer is saved, the listing is sent again through today's publish (R8).

- **D7 — After the sale (R8, A6, A12; Q8, Q10, Q11).** P6 "On sale now" shows the shop's link to
  the product (`ROUTES` with `appUrl()` on the server, never a hard-coded origin), Share on WhatsApp
  and Copy link, and each chosen marketplace's state from `platformListingService.summaries` in
  today's status words (Q11), read through `src/data-access-layer/platform-listing.dal.ts`. P7
  replaces the product page's "On marketplaces" block (`src/components/channel/listing-copy.ts`'s
  block) with "Where it's selling", the same rows plus D4's add. **P8.** Today's home line counts
  mirror problems from the daily look, for the top channel only
  (`server/channels/listing-problems.service.ts`); a refused create has no mirror. So
  `listing-problems.service` gains a count of this shop's `PlatformListing` rows refused at create
  and of rows waiting in `CHOOSE_PAGE` (through `platform-listing.repository.ts`), and
  `src/components/org/home/attention-lines.ts` (read through `src/data-access-layer/org/home.dal.ts`)
  adds "{n} Amazon listing needs a fix" with the refusals, one line per marketplace when several
  (Q10), and "{n} products: choose their Amazon page", each opening Products filtered to "Needs
  fixing" (today's filter), within today's cap of five.

- **D8 — The ready card (R1, A1; Q6).** The device shows P1 when the draft's missing list from
  listing-drafts' `saleMinimum` (already on `ProductDraftDTO` and `DraftRowDTO`) becomes empty, and
  again whenever it opens a draft whose list is empty: in the chat (listing-chat's C7 gains the card)
  and at the top of the form's Review step. In the bulk queue a ready row is the card's equivalent
  (ux.md P1 Many items; bulk-photo-drop B4); the card is not added there. No server state: the
  minimum is the truth.

- **D9 — The preview (R2, R6, R11, A2, A7; Q1, Q12).** P2 is the form's `BuyerPreview`
  (`ProductStepsForm.tsx`, `ProductEditOverview.tsx`) fed the saved product, full screen on a phone
  and a side panel from `lg:`. On a draft, opening it runs the device's pending quiet save first; on a
  product on sale, unsaved values are shown labelled "Not saved yet — buyers see the saved version"
  and nothing is saved (Q12); "Where it will sell" then uses D1's preview read. Edit opens the form
  and Back returns to the preview with the change, through a `from=preview` return like bulk's
  `from=batch` (R6).

## Hazards
- **H1 — A marketplace's refusal takes the product off sale.** Answered by D2 and D3: the sale commits
  with the job; the job never writes the product.
- **H2 — A redelivered job makes two listings, or misses one.** Answered by D3: an upserted draft, a
  row sent or sending left alone, a never-sent row claimed, and today's claim on each send.
- **H3 — A listing lands on the wrong Amazon page.** Answered by D3's `CHOOSE`: a match always asks (Q9).
- **H4 — A channel ticked on a stale screen is sent without the plan, or alone from its family.**
  Answered by D2's keep and D3's job, which checks the hard reasons again; dropped and reported, the
  sale unaffected.
- **H5 — A family member is sent alone.** Answered by D1's `FAMILY` reason, D2's keep and D3 (Q13).
- **H6 — One bad channel blocks the others.** Answered by D3: each channel's errors are caught and
  recorded on its own.

## Packages
None.

## UI approach
Screens, states and words are ux.md's (P1–P8). Rules: [src/components/CLAUDE.md](../../../../src/components/CLAUDE.md).
- **Per form factor (ADR-0050).** Phone first: P1 a card in the chat or at the top of Review; P2 a
  full-screen sheet with P3 below the preview and P5 sticky at the bottom; P4 a bottom sheet over P2
  that becomes a centred `FormDialog` from `md:`. `lg:` P2 a side panel beside the chat or form. P6
  replaces the form's success screen (product-form Q16's actions as Q8 lists them); P7 a section of
  the product page at every size.
- **Rendering.** The product page stays a server component; P7 reads D1 through the data-access
  layer, with D4's add as a client leaf. P1, P2, P3–P6 are client leaves inside the chat and form.
- **Behaviour.** `components/channel/sellPlacesApiClient.ts` (new) with `places`, `preview`,
  `addChannels`; `productsApiClient.putOnSale` gains `channels`; bulk's `batchApiClient` gains the
  preview and channels. Hooks: `useSellPlaces` (D1's read, re-read when the draft's version changes,
  at most once in 5 s), `useTickedChannels` (the ticks, defaulting to every `READY` channel),
  `useReadyCard` (P1's rule).
- **Surfaces.** `BuyerPreview`, `FormDialog`, `ResourceList` rows, `Badge`, `LockedAction` for P4's
  plan case, toasts; today's share actions from `home-share.tsx`. No new token. Words in
  `components/channel/sell-places-copy.ts` (new), `src/components/channel/platform-listing-copy.ts`
  (`CHOOSE_PAGE`), `product-copy.ts`, `home-copy.ts`, and the bulk and chat copy modules for their
  restored lines.

## Gates touched
- `one-repository`: `PlatformListing` written only by `platform-listing.repository.ts`, as today
  (`setCreateMode` is its new command); catalog writes nothing of channels.
- `module-boundaries`: channels' surface gains `sell-places.service` for the route layer and the
  data-access layer; catalog and listing import nothing of channels — catalog reaches it only through
  the job spec in `server/shared/jobs/`, and the choice is composed in the route layer (D2, D5).
- `feature-registry`: the sell-places read and preview `{ core: FREE }`; the add `{ feature: CHANNELS }`;
  the bulk preview `GET …/listing-batches/[id]/put-on-sale/preview` `{ core: FREE }` (a read); Put on
  sale stays core, carrying channels the job checks; the job in `JOB_FEATURES` naming `channels`, its
  `how` `SKIPS` through `lockedSkip`, as every channels job. The chat's C8 send uses listing-chat's
  sets route and D4's add; no new route.
- `db-ops-budget`: D1's read.
- `route-reachability` / `portal-boundary`: the routes and their admin twins, with their callers.
- `overlay-surfaces`: none new.
- Copy scan and `ROUTES`: every word in a copy module; the share link through `ROUTES`.

## Data model
None. `CREATE_MODE.CHOOSE` is a new value of a text column; no table changes.

## API / contract changes
[CONTRACT] `docs/contracts/channels.md`: `SellPlacesDTO` (places with state `READY`, `NEEDS` or a hard
reason; feeds, in or out with why; marked count), `sellPlacesService.keep`, `startForSale`, the
`pages_found` issue, the `CHOOSE_PAGE` status, `CREATE_MODE.CHOOSE`, the start-listings job.
[CONTRACT] `docs/contracts/catalog.md`: `putOnSale`'s `startListings`, the put-on-sale body's
`channels` and `PutOnSaleResult.channels`.
[CONTRACT] `docs/contracts/listing.md`: the bulk put-on-sale `channels` and its preview.

## Test plan
Cross-referenced to docs/TESTING.md; each name carries its A id.
- **Unit:** each state — ready, needs, made in hub, family, no category, locked, reconnect, unread
  (A3, A11; Q7, Q13, Q17); `keep` drops the hard reasons and never `NEEDS` (ADR-0053); the ready-card
  rule (A1); the issue-to-fact map for the chat (D6).
- **Integration (disposable database, marketplace stubbed):** D1's read for a product missing a
  barcode reads "Needs a barcode", and with it answered is ready (A3); Google on in the shop shows as
  included and a product without a photo as not in the feed with why (A4); the preview read with
  unsaved values writes nothing (Q12); Put on sale with no channels enqueues nothing, and the
  put-on-sale schema refuses an unknown channel (A5); with Amazon, one job in the sale's transaction;
  the job makes one listing draft and one publish job, never writing `Product` (A6, H1); a
  redelivery makes none, and a redelivery after the draft but before the claim sends it (H2); a draft
  left from an earlier "Put on Amazon" is sent, a row already sent is left (H2); a channel throwing
  does not stop the next (H6); the plan lost after queueing ends with a skip (Gates); the stubbed
  marketplace refuses and the product stays on sale with the reason on the listing and a home line
  (A6, A12); a match of pages refuses `pages_found`, raises no ticket, makes nothing and reads
  "choose a page", with a home line (Q9, P8); no match converts to `NEW` and builds its fields and
  check-only preview (D3, mutation-tested); choosing a page sends as `OFFER` (Q9); a hard reason at
  Put on sale is dropped and reported, the sale done (H4); adding Amazon to a product on sale starts
  its listing (A8); the bulk preview counts and a selection with Amazon starts one job per product
  ready for it (A9); the chat's C8 sends and a refusal maps to its fact (D6); two marked fields are
  counted (A10); D1's read within its statement budget.
- **Component:** P2 full screen on a phone and beside the form on a computer, Edit and Back return
  with the change (A2, A7); P3 rows and P4 explanations, the plan sheet (A3, A11); P6's states (A6).
- **Verified manually at 360px, 768px, 1280px:** every P1–P8 state row; B7 and C8 with their
  restored words.

## Delivery
Built after listing-chat (programme Q1); it needs listing-drafts U8, bulk-photo-drop U6 and
listing-chat U6.
1. **U1 — after listing-chat U6. [CONTRACT]** "Where it will sell": the read and its preview, the
   states, feeds per product, marked count, `keep`, their routes and admin twins (D1). Files:
   `channels/sell-places.service.ts`, `lib/validation/schemas/sell-places.schema.ts` (new),
   `server/channels/platform-listing.service.ts`, `server/listing/channel-readiness.service.ts`,
   `server/listing/shopfront-feed.service.ts`, the sell-places routes under
   `src/app/api/org/[orgId]/products/[id]/` and their admin twins under `src/app/api/admin/products/[id]/`,
   `server/subscriptions/feature-registry.ts`, `tests/unit/module-boundaries.test.ts`,
   `tests/integration/db-ops-budget.test.ts`, `docs/contracts/channels.md`.
2. **U2 — after U1. [CONTRACT]** Put on sale with channels and the start-listings job (D2, D3's job).
   Closes A5, A6 server side, H1, H2, H4–H6. Files: `server/catalog/product.repository.ts`
   (`putOnSale`'s enqueue), `server/catalog/product-team.service.ts`,
   `lib/validation/schemas/put-on-sale.schema.ts` (new), listing-drafts' put-on-sale routes (org and
   admin), `server/shared/jobs/` (`start-listings.job.ts`, new, and its registration),
   `server/channels/channels.jobs.ts`, `server/channels/listing-create.service.ts` (`startForSale`),
   `server/subscriptions/feature-registry.ts`, `docs/contracts/catalog.md`.
3. **U3 — after U2. [CONTRACT]** `CHOOSE` and `pages_found` in the send path, adding later, the home
   line's server read (D3's send, D4, D7's server). Closes A8, A12 server side, Q9. Files:
   `server/channels/listing-create.service.ts`, `server/channels/platform-listing.repository.ts`
   (`setCreateMode`, the counts), `server/channels/platform-listing.types.ts`,
   `server/channels/listing-plan.ts`, `server/channels/listing-problems.service.ts`,
   `src/data-access-layer/org/home.dal.ts`, the add route, `docs/contracts/channels.md`.
4. **U4 — after U3. [CONTRACT]** Bulk and chat completed: the bulk preview and channels, the chat's
   send and refusal card (D5, D6). Closes A9 server side. Files: `listing/bulk/batch.service.ts`,
   bulk's put-on-sale and preview routes, listing-chat's sets route, `listing/chat/chat.service.ts`,
   `server/channels/platform-listing.service.ts`, `server/subscriptions/feature-registry.ts`,
   `docs/contracts/listing.md`.
5. **U5 — after U4.** The ready card, preview, "Where it will sell", the can't-tick sheet and Put on
   sale to the places chosen (P1–P5; D8, D9). Closes A1–A5, A7, A10, A11 on screen. Files:
   `components/channel/sellPlacesApiClient.ts`, `components/channel/sell-places-copy.ts`,
   `components/channel/SellPlaces.tsx`, `components/channel/useSellPlaces.ts`,
   `components/channel/useTickedChannels.ts`, `components/shared/forms/product/ReadyCard.tsx`,
   `components/shared/forms/product/useReadyCard.ts` (all new), `src/components/shared/forms/product/ProductStepsForm.tsx`,
   `src/components/shared/forms/product/ProductEditOverview.tsx`, `src/components/product/console/productsApiClient.ts`,
   the chat's C7.
6. **U6 — after U5.** On sale now, "Where it's selling" on the product page, the home lines, B7's and
   C8's restored words (P6–P8; D5–D7 on screen). Closes A6, A8, A9, A12 on screen. Files: the form's
   success screen, the product page's marketplaces block, `src/data-access-layer/platform-listing.dal.ts`,
   `src/components/channel/listing-copy.ts`, `src/components/channel/platform-listing-copy.ts`,
   `src/components/org/home/attention-lines.ts`, `src/components/org/home/home-copy.ts`,
   `components/listing/bulk/SelectionSaleSheet.tsx`, `components/listing/bulk/bulk-copy.ts`,
   `components/listing/chat/chat-copy.ts`, the bulk and chat ux.md "Changes after sign-off" sections
   retired.

## Open questions
None for design. Q15 and Q16 record what this part completes for bulk-photo-drop and listing-chat;
Q17 (how a marketplace that needs facts is ticked, under ADR-0053) was confirmed by the owner with this TRD.
