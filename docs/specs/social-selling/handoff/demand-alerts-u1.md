# demand-alerts unit 1 — triggers and audience rules

- **Status:** done
- **Commit:** `demand-alerts unit 1: triggers and audience rules [CONTRACT]` (this commit)
- **Feature path:** `notification-hub/demand-alerts`. Next: unit 2 (re-check, guards, hours; switches and activity UI).
- **Decisions:** Q6, Q11, Q13, Q14 implemented; Q12 decided (askers are reached in their chat by unit 2).

## What changed
- `server/shared/jobs/demand-alerts.job.ts` (new): the six trigger specs (`alerts.price-cut`, `offer-started`,
  `restocked`, `cart-left`, `outbid`, `ending-soon`).
- Emitters, each on its own transaction: catalog `stock.repository.ts` (`stockChanged` takes the totals read before a
  command that can add stock; none → some enqueues `restocked`), `product.repository.ts` (form save and `bulkSetPriceIn`
  enqueue `price-cut` for a lower list price), `product-bulk.service.ts` (reads totals before a bulk stock edit);
  promotions `promotion.repository.ts` (`offerSaved` on create, replace and markdown; `createOffer`/`upsertMarkdown` now
  open their own transaction); cart `cart.repository.ts` (`cart-left` an hour on, keyed by version); bidding
  `bidding.service.ts` (`outbid` with a bid over a standing one; `ending-soon` an hour before the close).
- Notifications: `MARKETING_KIND` + four kinds; `audience-rules.ts` (`AUDIENCE_RULE`, `recipientsPage`, `askersPage`);
  `demand-alerts.service.ts` (trigger handlers, `alerts.fan-out` pages of 500); jobs registered in `notifications.jobs.ts`.
- Public reads: `audienceService.contactsReached`, `backInStockAskers`; `wishlistService.saverKeysOf`;
  `productService.alertFacts`; `promotionService.effectivePrices`, `liveOffer`; `cartService.leftFacts`;
  `biddingService.alertFacts`; `stockService.totalsOf`. `file-cohesion` RECORDED gains the two notifications files.

## Seams for unit 2
- **Gate (Q13):** `fanOut` in `demand-alerts.service.ts` drops a kind with no render. Put the shop's switch
  (`MessagingSettings.alerts`) beside it. Shipping renders turns the alerts on for everyone until the switch exists.
- **Re-check (R7):** a render answering null skips the delivery `NO_MESSAGE`; read facts there (`productService.alertFacts`,
  `promotionService.effectivePrices`, `cartService.leftFacts`, `biddingService.alertFacts`).
- **Hours / AlertGuard:** fan-out emits through `notificationsService.emit`, which queues `notify.deliver` at once; the
  hours delay needs a `startAfter` there or in the plug.
- **Askers (Q12):** `askersPage(orgId, productId)` answers the requests; the restock handler does not call it yet.

## Surprises
- Restock needs the total *before* the write, so each adding command reads it first (`totalsOf`), unlocked: two
  racing restocks can both see none, so a back-in-stock event is keyed per product and day (Q14).
- `product-alert.read.repository.ts` (new) holds the cut enqueue and `alertFacts`: `product.repository.ts` and `product.read.repository.ts`
  are size-pinned.

## Review (fresh context)
- Fixed: the outbid recipient was read when the page ran (a later bid made the leader "outbid"); the lead taken is
  now fixed in the bid's transaction (`outbidBidId`). An offer whose start moved left a stale check that alerted
  again; `offerStarted` now matches `startsAt`. Restock keyed by job let a race alert twice (Q14).
- Left for unit 2: bidding's old outbid email still goes beside `auction-outbid` (turn one off when renders ship);
  a platform-wide offer reads every saved product in one go; the bulk stock edit's "before" is read unlocked.
- A cart spans shops: one `cart-left` alert per shop whose products it holds.
- Bidder phones are raw `User.mobile`; `audience-rules.ts` normalises them before matching.

- The full integration run failed once in `audience-checkout-opt-in.test.ts` (Q8) and passed alone and on a rerun: a flake
  unrelated to this unit, worth watching.

## How to verify
`npx vitest run tests/integration/demand-alerts.test.ts` (7 tests: A1, A2, A3, A4, Q13) on the lane's database, then `npm run gate`.
