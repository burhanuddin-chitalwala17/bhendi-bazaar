# order-updates unit 1 — handoff

- **Status:** done
- **Commit:** `order-updates unit 1: receipt and order events through the hub [CONTRACT]` (this commit)
- **Feature path:** `notification-hub/order-updates`. Next: unit 2 (after U1, hub-marketing U1, whatsapp-sending U3, notifications-core U3).

## What changed
- `server/notifications/notification.types.ts` — `ORDER_EVENT_KIND` (`order-receipt`, `order-confirmed`) in the
  hub's kinds; an order event is `BUYER` only, facts are ids (`{ orderId }`).
- `server/notifications/policy.ts` — receipt: email at once; confirmed: no step yet (`ORDER_EVENT_POLICY`).
- `server/notifications/plugs.ts` — the email plug sends the receipt (`sendReceipt`), worded by the unchanged
  `getPurchaseConfirmationEmailTemplate` and `purchaseConfirmationSubject`; a confirmed delivery is SKIPPED.
- `server/notifications/notifications.service.ts` — `deliver` builds an order event.
- `server/notifications/email.service.ts` — `sendPurchaseConfirmationEmail` removed (no caller).
- `server/checkout/payment-confirmed.ts` — emits the receipt once per order and `order-confirmed` once per shop,
  in one transaction after the paid transition; keys `order:<id>:receipt`, `order:<id>:confirmed:<orgId>`.
- `server/checkout/order-receipt.service.ts` — new: the order as the receipt shows it, read at send time.
- Docs: decisions Q4 implemented, Q6 and Q7 added; `docs/contracts/notifications.md`; both domains' `CLAUDE.md`.

## Seams for unit 2
- **Shipped and delivered are not new events** (Q6): they are the parcel notices `NOTICE_KIND.BOOKED_BUYER` and
  `NOTICE_KIND.DELIVERED`. Give those two kinds, and `order-confirmed`, the WhatsApp step in `policy.ts`; with the
  switch off or no opt-in they keep today's email (the receipt stays email in every case, R4).
- `policyFor(kind)` takes only the kind today. The switch and opt-in are per shop and per buyer, so unit 2 needs a
  policy that can read `orgId` and the recipient, or a plug that decides and creates the fallback email itself (D3).
- `order-confirmed`'s recipient is the buyer's **email**; the WhatsApp plug must resolve the buyer's number itself.
- A parcel notice's recipient is an address and its facts a snapshot; an order event's facts are `{ orderId }`.

## Surprises
- The paid transition (`orderRepository.confirmPaid`) is one conditional statement, not a transaction, so the
  events are written in their own transaction right after it (Q7). It runs once per order; the keys make a repeat harmless.
- A crash between the paid transition and that transaction loses the receipt with only a log line, as the old
  fire-and-forget send did. No unit owns a sweep for it; a paid order with no `order:<id>:receipt` event is the query.
- `withWireItems` types `shipments` as an intersection; `flatMap` over it sees raw rows, so the receipt read loops.
- The receipt snapshot pins dates through `formatDate`, which formats in the machine's zone.

## How to verify
- `npx vitest run tests/unit/order-events.test.ts`
- `env -u MIGRATE_DATABASE_URL -u CREDENTIAL_KEYS DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/order-receipt-hub.test.ts`
  — the snapshot was recorded on the old pipeline, so a pass is the word-for-word proof (A4).
