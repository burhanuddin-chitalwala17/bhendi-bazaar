# Contracts — notifications

- **Verified:** 2026-12-04
- **Covers:** `server/notifications/notification.types.ts`

The hub's one inbound shape ([ADR-0069](../adr/0069-notifications-are-one-hub-every-module-plugs-into.md),
notification-hub/notifications-core D1). It crosses domains on the server, not the wire; rules are in
[CONTRACTS.md](../CONTRACTS.md).

**An event** — `notificationsService.emit(tx, input)`, parsed by `emitInput`. `kind` is one of
`NOTIFICATION_KIND`, for a parcel notice `NOTICE_KIND`, or for a buyer's order `ORDER_EVENT_KIND` (`order-receipt`,
`order-confirmed`; always `BUYER`, facts `{ orderId }`; order-updates D1, Q6, Q7), or for a message meant to sell
`MARKETING_KIND` (`price-dropped`, `back-in-stock`, `cart-left`, `auction-outbid`, `auction-ending-soon`; always `BUYER`, `recipientRef` the shop's audience contact id; hub-marketing D1); `audience` is `SHOP_MEMBERS` (every member of
`orgId`) or one named recipient in `recipientRef`: `BUYER`, `SHOP_INBOX` or `STAFF_INBOX`; `eventKey` is unique per
real happening, so emitting it again is the same event and tells nobody twice; `facts` maps a short name to an id
or key (no spaces, at most 64 characters), never a message body. A parcel notice's facts are instead its
`parcelNoticeData` snapshot and it names its `shipmentId` (notifications-core D6, Q15). The
emitter never names a channel: `policy.ts` decides. With the shop's `orderUpdatesOnWhatsApp` on, a `BUYER` event of
`order-confirmed`, `booked_buyer`, `delivered`, `cancelled_buyer` or `refund_started_buyer` is one `whatsapp` delivery
instead (order-updates D2, D3, Q13): a utility send in the event's own starter (`ORDER_UPDATE_TEMPLATES`, blanks
`order_code`, `shop_name`, and `tracking_link` for shipped) once Meta approved it, else in the generic `bb_order_update`
(Q12); whatever stops it falls to email (confirmed: to nothing, the receipt carried it, Q8), and `notify.wa-fallback`
emails any other update not delivered 15 minutes on. Called inside the emitter's transaction, so the event and
its deliveries commit or roll back with the business row.

**A marketing kind's words** — `marketing-messages.ts`: one table, per `MARKETING_KIND`, of a render taking
`{ orgId, contactId, facts }` and answering `MarketingMessage` (`whatsApp: { template: { name, language }, values }`,
`email: { subject, html }`), `{ skip: MarketingSkip }` when the fact is no longer true, or null with nothing to say. It is called at each send. A marketing
delivery that did not go is SKIPPED with `reason` one of `MARKETING_SKIP` (OVER_LIMIT, NOT_OPTED_IN, STOPPED,
NO_CHANNEL, SPEND_LIMIT, SPEND_LIMIT_NOT_SET, NO_MESSAGE, NOT_SHOP_CONTACT, and demand-alerts' PRICE_ROSE_BACK, SOLD_OUT, ORDERED, AUCTION_CLOSED); a WhatsApp skip that falls to email is followed by an
`email` delivery for the same event (hub-marketing D1, D4).

**Unsubscribe** — every marketing email carries `List-Unsubscribe` (`<mailto:support…>, <appUrl/api/unsubscribe/<token>>`)
and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, and a footer link to `/unsubscribe/<token>`. The token
(`unsubscribe-token.ts`) is HMAC-signed `{ sender, contactId, channel: EMAIL, issuedAt }`. `POST /api/unsubscribe/[token]`
answers 200 or 400 with no body; the page records the stop on open; `POST /api/unsubscribe-undo/[token]` answers 303
to `/unsubscribe/<token>/undone` (hub-marketing D3, Q4). Each stop or undo is a consent event, source `EMAIL_LINK`.

**Spending limit** — campaigns emits `spending-limit` (SHOP_MEMBERS; facts `{ orgId, month }`, key
`spending-limit:<orgId>:<month>`) once an IST month, from `campaigns.limit-notice`, the job enqueued in the send's
transaction that claimed the month's notice; the Needs you bell and the morning email, opening
`ROUTES.org.messaging(orgId, { limit: true })`. Still open while it is that month and the shop is at its limit or has sends held
(hub-marketing Q5).

**Still open** — `notificationsService.registerStillOpen(kind, check)`: the kind's owner answers, for a batch of
facts, which items still need the shop; the rest leave the Needs you list.

**Still-open checks are registered in one place** — `still-open.registry.ts` (decisions Q10): an emitting unit adds
its kind's check there; the bell route and the morning email call `registerStillOpenChecks()` before reading.

**The bell** — `GET /api/org/[orgId]/notifications` answers `NeedsYouDTO { rows: NeedsYouRow[], count }`: each row
`{ key, kind, title, href, at (ISO), count }`, one per item or one per kind once it has three or more (ux: Many
items). `title` is worded and `href` is our own screen (`kind-view.ts`); the browser formats only the time.

**A member's switches** — `PUT /api/org/[orgId]/notifications/prefs` takes `notificationPrefsSchema`
(`{ morningEmail: boolean }`, strict) and answers `NotificationPrefsDTO`. No row means the morning email is on.

**Demand alerts' triggers** (notification-hub/demand-alerts D1) — shared job specs in `server/shared/jobs/demand-alerts.job.ts`,
enqueued on the emitter's transaction, handled in `notifications.jobs.ts`:
`alerts.price-cut { cuts: [{ productId, fromPaise, toPaise }] }` (catalog: a form save or bulk edit lowering a list price),
`alerts.offer-started { promotionId, startsAt }` (promotions: an automatic offer saved, due at its start),
`alerts.restocked { productIds }` (catalog's stock repository: none to some), `alerts.cart-left { cartId, version }`
(cart: due an hour after a change with lines), `alerts.outbid { eventId, bidId }` and `alerts.ending-soon { eventId, endAt }`
(bidding: a bid over a standing one; an hour before the close). Facts per kind: `price-dropped { productId, fromPaise, toPaise }`,
`back-in-stock { productId }`, `cart-left { cartId }`, `auction-outbid { eventId, bidId }`, `auction-ending-soon { eventId }`.
Each recipient's event key is `<trigger key>:<contactId>`. A kind fans out only while the shop's switch for it is on
(`ALERT_SWITCH`). Every trigger, on or off, writes an `AlertTrigger` (its key, `alert`, `reach`: the people it named before
consent), deleted past 31 days. `alertsCardService.card(orgId)` answers `AlertsCardDTO` (`state`: `ALERTS_STATE` READY,
NOT_CONNECTED or AT_LIMIT; `rows`: `AlertRowViewDTO[]`, `AlertRowDTO` plus `orders30`, `audience` and `estimatePaise`) and
`setSwitch` sets one and answers it (`PUT /api/org/[orgId]/notifications/alerts`, owner only, `{ alert, on }`).
`alertsCardService.activity(orgId, alert)` answers `AlertActivityItemDTO[]` (`id`, `at`, `product`, `outcome`:
`ALERT_OUTCOME`, `reason`: `MARKETING_SKIP` or null, `orders`: codes), newest 30
(`GET /api/org/[orgId]/notifications/alerts/activity?alert=`, owner only). An order counts for the latest alert sent to the
same buyer (number or email) about a product it bought in the 48 hours before it; a cart alert is about any of the shop's (demand-alerts Q20).

**Public reads it added elsewhere** — `audienceService.contactsReached`, `audienceService.backInStockAskers`,
`wishlistService.saverKeysOf`, `productService.alertFacts`, `promotionService.effectivePrices`, `promotionService.liveOffer`,
`cartService.leftFacts` (with `unitsByOrg`), `biddingService.alertFacts` (with `slug`), `stockService.totalsOf`; for the card
(Q19) `audienceService.countReached`, `audienceService.reachOfContacts`, `wishlistService.saversOf`, `cartService.holdersOf`,
`biddingService.bidderReach`, `shopBuyersService.ordersSince` (paid orders: `id`, `code`, `at`, `phone`, `email`, the shop's
`productIds`), and campaigns' `rates` (`estimatePaise`).
