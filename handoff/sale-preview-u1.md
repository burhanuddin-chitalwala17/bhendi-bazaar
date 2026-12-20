# Handoff — sale-preview U1 (done; "Where it will sell", server only)

- **Done:** 2026-12-20, lane 2, branch `ai-listing-lane2` (local build mode: committed, never pushed). [CONTRACT], no migration.
- **Closes:** D1 (the read, its preview, `keep`, feeds per product, the marked count; routes and admin twins). Decisions Q3, Q7, Q13, Q17 `implemented (unit 1)`.
  U2 is **not** started. U1 needed nothing of listing-chat U3-U6 or bulk U6: only channels' readiness and the shop's feeds (verified against the TRD).

## What exists
- `server/channels/sell-places.service.ts`: `forProduct(orgId, id)` (saved), `preview(orgId, id, input)` (device's unsaved values, filled as a save fills them, nothing
  written), `keep(orgId, ids, channels)` (drops a channel only for a hard reason: made in hub, family, no category, no plan, lapsed connection; never missing facts).
  Pure rules in `sell-places.ts` (`hardReasonOf` is the one rule the read and `keep` share; `needsOf`); DTOs and `SELL_STATE`/`HARD_REASONS` in `sell-places.types.ts`.
- `platformListingService.placeStatuses` (a draft skips `ensure`; one failing marketplace is `unread`, never a throw); `channelReadinessService.unsavedSubject`,
  `forProductsOn(channels, subjects)`, `reasonsOf` exported; `shopfrontFeedService.placesFor` (two reads however many products), `feedGap` and `isFetchableRef` in
  `shopfront-feed.ts` (the feed's own `sendable` now asks `feedGap`, so what the shop is told is what the feed does); `shopfront-feed.types.ts` (`FeedPlace`, `FEED_GAP`).
- Catalog: `productService.sellBases` / `productLookupRepository.sellBasis` (drafts included; adds bidding hold, suggestion-mark count); `product-sell.types.ts`.
- Routes, `{ core: FREE }`: org `GET …/products/[id]/sell-places`, `POST …/sell-places/preview` (`sell-places.schema.ts`, `.strict()`); admin twins; `sellPlacesApiClient` and `adminSellPlacesApiClient`.

## Seams for the next units
- **U2:** the put-on-sale routes call `sellPlacesService.keep(orgId, [id], body.channels)` before `putOnSale` and hand the kept list to catalog (`channels` of `MarketplaceChannel`
  is `MARKETPLACE_CHANNELS`; `put-on-sale.schema.ts` should reuse it). `keep` answers per product in order and 404s a product that is not the shop's.
- **U3:** the add route reuses `keep`; `HARD_REASONS` is the list the job rechecks. `CREATE_MODE.CHOOSE` and `startForSale` are untouched.
- **UI (U5):** `SellPlacesDTO.marketplaces[].state` drives tick (only `ready`), the sheet (`needs` with `needs`/`moreNeeds`) and the reasons; `feeds[].state` `off` / `locked` / `not_in_feed` + `gap`.

## Surprises
- A feed's place needed the feed's own rule, which lived inline in `sendable`; it is now `feedGap`, with `isFetchableRef` moved from the DAL (behaviour unchanged, `shopfront-feed` tests green).
- `sellBases` reads a draft, so `product-visibility`'s census gained one read (`sees drafts on purpose`) and `product.service.ts` now imports `@server/bidding/bidding-lock` (as admin.product.service already does).
- The read is 7 statements for a draft with two marketplaces and a feed on (budget 8, `db-ops-budget`).
- A feed is `locked` for a shop without Channels (the feed leaves such a shop out), `off` when the shop's setting is off.

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/unit/sell-places.test.ts tests/integration/sell-places.test.ts tests/integration/db-ops-budget.test.ts`
