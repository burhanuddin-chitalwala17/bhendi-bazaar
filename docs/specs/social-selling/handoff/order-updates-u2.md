# order-updates unit 2 — handoff

- **Status:** done
- **Commit:** `order-updates unit 2: WhatsApp updates, fallback, card [CONTRACT] [MIGRATION]` (this commit)
- **Feature path:** `notification-hub/order-updates`. Last unit of the subfeature: closing (spec Implemented) is the owner's.
- **Decisions:** Q5 implemented; Q8 added and implemented (starter words, confirmed falls to the receipt, links to Channels, owner-only).

## What changed
- Migration `20261204140000_order_updates_on_whatsapp`: `MessagingSettings.orderUpdatesOnWhatsApp` (default off). New column only.
- campaigns: `setOrderUpdates`; `order-updates.service.ts` (the card: state, price, this month's sends and cost);
  `whatsAppSendService.reached`, `orderUpdatesThisMonth`; `ORDER_UPDATE_SOURCE`, `ORDER_UPDATE_TEMPLATE`, `ORDER_UPDATES_STATE`.
- channels: `whatsapp-ready.service.ts` (`whatsAppReady(orgId)`), kept out of `channel-connection.service.ts`, which is at the 25 KB cap.
- audience: `contactByEmail` (finds the buyer's contact, never creates one). checkout: `orderReceiptService.codeOf`.
- notifications: `isOrderUpdateKind` (confirmed, `booked_buyer`, `delivered`); `policyFor(kind, { orderUpdatesOnWhatsApp })`;
  `emit` reads the switch for a BUYER order update; `order-update-plug.ts` sends UTILITY in `bb_order_update` and falls
  back to email. A SENT outcome may carry `checkAfterSeconds`. `deliver` then settles the row and queues `notify.wa-fallback` in
  one transaction. `checkWhatsApp` writes the email row when the send is not DELIVERED or READ.
- UI: `OrderUpdatesCard` + `useOrderUpdates` on the Notifications page (owner only), `PUT /api/org/[orgId]/notifications/order-updates`.
- Registries: feature-registry (route, job), file-cohesion RECORDED (`order-update-plug.ts`).

## Seams for later
- Per-event words (ux.md "Shipped 🚚 Track: <link>") need per-event starters in `campaigns/templates.ts`. Then pick the
  template by kind in `order-update-plug.ts`. Q8 records why one generic starter is used today.
- "Connect WhatsApp" and "Raise limit" link to Channels. Point them at the Messaging page once whatsapp-sending U4 adds a route.
- Cancelled and refunded on WhatsApp stay parked (spec Later).

## Surprises
- `deliverByWhatsApp` keeps a SKIPPED `WhatsAppSend` row for a buyer who has not opted in. Count queued sends, not rows.
- An unanswered spending-limit step holds every send. The card shows it as "At the spending limit" (review finding), and
  the updates go by email.
- The switch is read twice: at emit, which picks the channel, and again at send. A shop that turns it off in between gets email.

## How to verify
- `npx vitest run tests/integration/order-updates-whatsapp.test.ts` (7: A1, A2, A3, D4 twice, not connected, spend limit).
- `npm run gate`. The full `npm run test:integration` was green (154 files).
