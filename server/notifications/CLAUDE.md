# notifications — domain rules

- **Verified:** 2026-12-04
- **Covers:** `server/notifications/**`

Transactional email. One provider (Resend, in `email.service.ts`), one shell, eight templates.

**A send from a job is keyed on the job.** `notifications.jobs.ts` holds the worker's handlers (today
`org.email-changed`, org-profile Q25); each passes an `idempotencyKey` derived from the job id, so a
redelivered job is one email (ADR-0038 D4). The job's spec lives in `server/shared/jobs/`, so the
domain that enqueues it never imports this one.

**A parcel email is an event on the hub** (order-fulfilment (`431ed6e7:docs/specs/own-store/order-fulfilment/trd.md`) D8,
notifications-core D6). `notice.service.ts` emits it on the caller's transaction, keyed per (parcel, kind,
audience, ref), as one email delivery at once to the address resolved when written; the event names its
`shipmentId`, which is how shipping's sweeps skip a parcel already told and the admin's history is read. Kinds
and wording: `notice.types.ts`, `templates/parcelNoticeEmail.ts`; sent by the email plug, keyed `notice-<id>`.
`notify.send` only drains jobs queued before the move. A notice's data never holds a buyer phone or address (spec A10).

**The receipt is an event too** (notification-hub/order-updates D1, Q6, Q7). Checkout emits `order-receipt` once per
order and `order-confirmed` once per shop after the paid transition; facts are the order id, and the email plug reads
the order through checkout's `order-receipt.service` when it sends. Only the receipt is an email (R4). Shipped and delivered are the parcel notices `booked_buyer` and `delivered`.

**Order updates go on WhatsApp when the shop says so** (order-updates D2, D3, Q8, Q12, Q13). `emit` reads the shop's switch
for a buyer's confirmed, shipped, delivered, cancelled or refund started; on, the one delivery is `whatsapp`, sent by
`order-update-plug.ts` as a UTILITY send in the event's own starter once approved, else `bb_order_update`, to the buyer's
contact found by email. Anything that stops it falls to email (confirmed falls to
nothing: the receipt is its email). A send Meta took is settled SENT with `notify.wa-fallback` queued in the same
transaction for 15 minutes on; not DELIVERED or READ by then, the email row is written. A late delivery does not unsend it.

**The hub: a module emits, the hub delivers** ([ADR-0069](../../docs/adr/0069-notifications-are-one-hub-every-module-plugs-into.md),
notification-hub/notifications-core). `notificationsService.emit(tx, { kind, orgId, audience, facts, eventKey })`
writes a `NotificationEvent` (unique key) and one `Delivery` per (event, recipient, channel) on the emitter's
transaction; a repeated key writes nothing. `policy.ts` alone picks channels and timing per kind; a module never
names a channel. Only an `AT_ONCE` row enqueues `notify.deliver`; `DIGEST` rows wait for the morning email; a
`badge` row still `PENDING` *is* the unread badge. Channels are plugs in `plugs.ts`. Facts are ids only, refused
otherwise by `eventFacts`; a member's address is read when sending, never stored (a parcel notice keeps its
snapshot and address, as `Notice` did: Q15). A kind's owner registers `stillOpen`
so the Needs you list drops what was fixed (marked `SUPERSEDED`).

**A message meant to sell tries WhatsApp, then email** (notification-hub/hub-marketing D1, D2, Q3). A `MARKETING_KIND`
event names the shop's audience contact; its one delivery is `whatsapp`, sent through campaigns' `deliverByWhatsApp`
(purpose MARKETING). Not opted in, stopped, no number, or held at the spend limit for a buyer opted in to email (the held send withdrawn) is a
SKIPPED row plus a new `email` row, written in one transaction by whichever job settled it (`fallBack`). Over the
how-often rule is skipped on both. The email asks `marketingEmailService.admit`, which counts the same
`MarketingTouch` under the same lock. A WhatsApp accepted and never delivered was counted, so no email follows. The
words come from the kind's owner, in `marketing-messages.ts`, rendered at each send.

**A demand alert starts where its fact changes** (notification-hub/demand-alerts D1, D2, Q11–Q13). Catalog, promotions,
cart and bidding enqueue the shared specs in `server/shared/jobs/demand-alerts.job.ts`; `demand-alerts.service.ts` re-reads
the fact, prices through `promotionService.effectivePrices` (ADR-0018), and queues `alerts.fan-out` per (kind, shop). A page
is 500 contacts an `AUDIENCE_RULE` (`audience-rules.ts`) reaches, opted in on WhatsApp or email, each one event keyed
`<trigger key>:<contactId>`; a full page queues the next. A kind fans out only while the shop's switch for it
(`MessagingSettings.alerts`, `ALERT_SWITCH`) is on; a page outside the shop's hours re-queues for the next opening, except
ending-soon, which is dropped; a price drop takes an `AlertGuard` (per kind, product, contact, IST day, up to
`alertsPerProductPerDay`). Each render in `demand-alert-messages.ts` re-reads its fact at send and skips with why (R7).
Askers of "Tell me when it's back" are told in their own chat by `tellAskers` (Q12). "Alerts to buyers" is `alerts-card.service.ts` (Q19–Q21): an
off row's estimate comes from `AlertTrigger`, written for every trigger on or off; orders are matched to alerts in
`alert-figures.ts` (same buyer, the alert's product, 48 hours, latest alert wins).

**Every marketing email carries a way out** (hub-marketing D3, Q4). `sendMarketingEmail` adds RFC 8058's headers and
the footer from `unsubscribeService.linksFor`; the signed token (`unsubscribe-token.ts`) names sender and contact and
never expires. A one-click POST or opening the page records a STOP for that sender's email only; Undo is honoured
only while the latest email change is that link's stop, within 30 days.

**What waits, and for how long** (notifications-core D3, D4, D7). A check is registered in `still-open.registry.ts`
only, and every reader of open items (the bell route, the morning job) calls `registerStillOpenChecks()` first (Q10).
The morning email is `notify.digest`, queued for the next 09:00 IST by the `emit` that writes a DIGEST row (Q12);
it settles every row it covers, so a twin run sends nothing, and a failed send leaves its rows waiting and fails the
job. A member's off switch is `MemberNotificationPrefs` (no row = on); the badge and at-once alerts have none.
`social.retention` (queued daily by `channels.maintain`) deletes events past 13 months, their deliveries by cascade (Q7, Q11).

`contactMessageEmail.ts` is the one addressed to the store, not a buyer: Contact us delivers
a message to `SUPPORT_INBOX` with the sender as Reply-To and stores nothing, so its route
awaits the send and reports a failure (contact-us (`431ed6e7:docs/specs/contact-us/trd.md`) D2, D4).
A signed-in sender's Reply-To is the session's email, never one from the request body.

## Every email renders through `renderEmail`

`templates/layout.ts` owns the whole document — doctype, head, stylesheet, accent bars,
header, optional banner, footer. A template supplies **only what differs**: title, tagline,
body, and any CSS the shared sheet does not already carry.

A template that writes its own `<!DOCTYPE>`, `<head>`, header or footer is a defect — that
is exactly the duplication this file exists to prevent, and it is how four emails came to
carry four copies of the same footer. `tests/unit/email-templates.test.ts` fails a second
`email-wrapper` in one document.

**Adding an email:** a new file in `templates/`, returning `renderEmail({...})`, plus a
`send*` method on `EmailService`. Compose the body from the layout's blocks — `greeting`,
`paragraph`, `closingNote`, `button`, `noticeBox`, `alternateLink`, `detailPanel` — and add
a block there rather than a second hand-rolled copy of one.

## Interpolated data is escaped

Names, addresses, order notes and product titles are typed by people, so every one of them
goes through `esc()` (Invariant 4's reasoning, applied to output). `paragraph` and the other
block helpers take *markup* and do not escape it — escape the values you interpolate into it.
`greeting` and `renderEmail`'s own fields escape for you.

## Money

Templates format with `formatPaise` from `formatters.ts` — integer paise in, rupees out
([ADR-0004](../../docs/adr/0004-money-as-integer-paise.md)). This module is the documented
exception to "server code never formats money": an email has no client to format it.

## Brand facts are declared here, not imported

`BRAND_NAME` / `BRAND_TAGLINE` live in `layout.ts` because `server/` must not import from
`src/`. Absolute links come from `appUrl()`, never a hardcoded origin.
