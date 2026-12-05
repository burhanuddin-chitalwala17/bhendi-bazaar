# inbox-whatsapp unit 3 — order card, checkout link, files

- **Status:** done
- **Commit:** `inbox-whatsapp unit 3: order card, checkout link, files [CONTRACT]` (this file's commit)
- **Verified:** 2026-12-04
- **Decisions:** Q14 added, implemented (unit 3). Departures from the TRD and ux.md are listed in it.

## What changed
- `server/inbox/inbox-order.service.ts` + `.types.ts` (`inboxOrders.card` / `.sendLink`):
  - A cart's card is computed on every read: retailer ids → our products through the source's `catalogueProducts`, priced and stock-checked by cart's `checkoutLinkService.preview`. Unknown ids read **No longer sold**.
  - Send checkout link makes a link of the in-stock items (`sourceRef` = the cart message id) and sends it as the member's held reply (`inboxSendService.send`). Refused outside free replies (409) and when nothing is in stock (422).
- Cart: `checkoutLinkService.preview`, `.sentFor` (newest link time + the order any link became), `CHECKOUT_LINE_STATE`.
- Channels: WhatsApp `fetchMedia` (Graph `/{media-id}`, then the file with the token, only to `*.fbsbx.com`, capped at 100 MB); `catalogueProducts` on the port and `conversationSources`; `catalogueRepository.productsFor`. `providers/meta/media-download.ts` holds the capped read Instagram now shares.
- Route `GET|POST /api/org/[orgId]/inbox/messages/[id]/order` (`orderLinkSchema`), feature-registry lines.
- UI: `order-card.tsx`, `useOrderCard`, `useSendCheckoutLink`, `orderCardApiClient`, `ORDER_CARD_COPY`. The bubble renders an inbound CART as the card.
- Contracts: `docs/contracts/inbox.md`, `cart.md`. No migration.

## Seams
- A template with a link blank: `whatsAppTemplateService.forChat` fills only `CUSTOMER_NAME` and `SHOP_NAME`. Add a link value there to send a link outside the window.
- The list row still says **Cart**. "Sent a cart · n items" needs the item count in the row's preview.

## Surprises
- The media route and `inboxRead.media` already existed (inbox-core U5). Only the source was missing.
- The cart fact carries no prices, so "Prices are as on your shop today." always shows (Q14).

## Review (fresh context)
- Fixed: our own 409 and 422 refusals show the server's words and refresh the card, with no Try again. The line states are one closed set in cart, compared by constant. Only an inbound cart is a card.
- Accepted (Q14): a double tap can make a second link, but only one message goes.

## How to verify
`npx vitest run tests/unit/whatsapp-inbox-source.test.ts tests/integration/inbox-whatsapp-order.test.ts` (A4, A5, R6), then `npm run gate`.
