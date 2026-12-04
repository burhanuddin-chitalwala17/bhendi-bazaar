# Contracts — checkout

- **Verified:** 2026-12-03
- **Covers:** `server/checkout/*.types.ts`

The checkout shapes that cross the browser/server boundary. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## Orders
`Shipment` is declared in three places across `src/domain/order.ts` and `server/checkout/order.types.ts`. Timestamp fields (`estimatedDelivery`, `createdAt`, `updatedAt`) are typed `Date` on the client side and `string` on the server side; JSON delivers strings, so Rule 3 is not currently met.

Order creation (`create-with-shipments`) accepts **unpriced lines** — `{ productId, quantity, size?, color?, fromLinkId? }` (`fromLinkId`: the checkout link that added the line, attribution only) — plus a `displayedGrandTotal` used only for the changed-mid-session comparison and never persisted (PR-38). The optional variant (PR-43) is validated against the product's declared options server-side; on every outbound items array, `price` is the unit price actually paid and lines are rebuilt from `OrderItem`/`ShipmentItem` rows — the JSON blob is legacy. `paymentStatus` crosses the wire in **no direction** since PR-39: the update route is deleted, and the paid/failed transitions in `order.repository.ts` are the only writers (ADR-0005).

Order creation accepts an optional **`offersConsent: boolean`**, the checkout box (social-selling/audience D1, Q8); the order stores it with the server's wording version (`CHECKOUT_CONSENT_VERSION`), never one the request names. When a ticked order's payment is confirmed, checkout enqueues the shared job **`audience.checkout-opt-in`** (`server/shared/jobs/checkout-opt-in.job.ts`: `orderId`, `shops`, `phone`, `email`, `name`, `version`, `tickedAt`).

Order creation answers **409** for a sold-out item since PR-104, where it previously answered 400 for every failure — a client could not tell an unavailable item from a malformed payload. Failures now travel in the one envelope (`toErrorResponse`, ADR-0013). Order **codes** returned in `code` are `BB-` plus eight characters since PR-104 ([ADR-0025](../adr/0025-order-codes-are-random-not-sequential.md)); the older `BB-1042` shape remains valid for ever, and `POST /api/orders/lookup` accepts both.

## social-selling/inbox-core — a chat's recent orders (inbox decisions Q28, Q31)

**`shopBuyersService.recentOrders(orgId, { phone, linkOrderIds }, take = 5)`** answers **`ShopBuyerOrderDTO[]`** (`id`, `code`,
`placedAt` ISO, `status` `OrderStatus` summarised from this shop's own parcels, `fromLink`), in `server/checkout/order.types.ts`:
paid orders holding a parcel of this shop whose delivery number is the given one (E.164, E.164 without `+`, or
national) or whose id is among `linkOrderIds` (the orders the chat's checkout links became, inbox Q31), each once,
newest paid first. `fromLink` is true when only a link ties the order to the chat (no number, or another number: a
forwarded link, checkout-links Q9). No number and no ids, or an unreadable number and no ids, answers none. The inbox's
details panel is the reader.
