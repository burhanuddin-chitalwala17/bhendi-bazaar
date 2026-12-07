# hub-marketing unit 1 — WhatsApp plug and fallback order

- **Status:** done
- **Commit:** `hub-marketing unit 1: WhatsApp plug, email fallback [CONTRACT]` (this commit)
- **Feature path:** `notification-hub/hub-marketing`. Next: unit 2 (after U1 and consent-core U1): unsubscribe headers, page, undo.
- **Decisions:** Q2 implemented; Q3 added and implemented (stopped falls to email; held falls to email only where email
  is allowed, the held send withdrawn as `FELL_TO_EMAIL`; each kind's words in one table).

## What changed
- `server/notifications/notification.types.ts`: `MARKETING_KIND` (`price-dropped`, always BUYER, recipient = audience
  contact id), `MARKETING_SKIP` reasons, `DELIVERY_CHANNEL.WHATSAPP`.
- `policy.ts`: a marketing kind is one `whatsapp` AT_ONCE step.
- `marketing-plugs.ts` (new): the `whatsapp` plug (through `deliverByWhatsApp`, MARKETING, key `delivery-<id>`) and the
  marketing email (`marketingEmailService.admit`, then `sendDelivery`, key `delivery-<id>`).
- `marketing-messages.ts` (new): `MarketingRender` per kind; `marketingMessages.use` is the test seam. Empty today.
- `plugs.ts`: `PlugOutcome` SKIPPED may carry `fallBackTo`; `notifications.service.ts` `fallBack` settles the row and
  writes and enqueues the next channel's row in one transaction.
- campaigns: `marketing-email.service.ts` (new; same lock, same `MarketingTouch`, idempotent on `sourceRef`),
  `whatsAppSendService.withdrawHeld`, `SKIP_REASON.FELL_TO_EMAIL`, `SKIP_FOR_MAY` moved to `messaging-rules.ts`.
- audience: `audienceService.emailAddress`.
- Docs: contracts for notifications and campaigns, both domains' `CLAUDE.md`, the Delivery schema comment (no migration).

## Seams for the next units
- **hub-marketing U2:** the marketing email is sent in `sendMarketingEmail` (`marketing-plugs.ts`). Add the
  `List-Unsubscribe` headers and footer there. `emailService.sendDelivery` takes no headers yet.
- **demand-alerts U2:** add its kinds to `MARKETING_KIND` and its renders to `RENDERS` in `marketing-messages.ts`. A
  render answering null is the re-check (skipped `NO_MESSAGE`). Do not ship a render before hub-marketing U2: until
  then a marketing email has no unsubscribe link (R4).
- **order-updates U2:** `fallBackTo` on a plug's SKIPPED is the generic fallback. A utility WhatsApp step can use it.
- Reports (R5, ux "Skipped"): an event with no SENT delivery is skipped. Group on the last row's `reason`. A
  WhatsApp row SKIPPED with an email row after it was a fallback, not a skip.

## Surprises
- The review caught a lost alert: a held WhatsApp send was withdrawn even for a buyer with no email consent. Now
  email consent is asked first, and the send stays held otherwise (test and mutation added).
- The shop's "told once at the limit" (`tellShop`) is not acted on by the hub; nobody tells the shop yet.
- Integration files share the fixture shop: run them one at a time, never several files in one `vitest run`.

## How to verify
`npx vitest run tests/integration/hub-marketing.test.ts` (10 tests), then `npm run gate`.
