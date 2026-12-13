# CLAUDE.md — campaigns domain

- **Verified:** 2026-12-04
- **Covers:** `server/campaigns/**`

> Read the project-wide rules first: [`/CLAUDE.md`](../../CLAUDE.md). Requirements are in
> [docs/specs/social-selling/whatsapp-sending/](../../docs/specs/social-selling/whatsapp-sending/); every decision is in its `decisions.md`.

## Purpose
The one door every business-initiated WhatsApp message goes through: it asks consent, applies the shop's
how-often rule and its spending limit, and answers sent, skipped or held. It also keeps the shop's messaging
settings and what each message costs.

## Boundaries
**Owns:** `MessagingSettings`, `MessagingSpend`, `WhatsAppSend`, `MarketingTouch`, `WhatsAppTemplate`, `Campaign` and its `CampaignRecipient`s. **Does not own:** contacts or
consent (audience, asked through `audienceService.may` inside the send's transaction), the WhatsApp connection
(channels).

## Rules
- **Every send goes through `whatsAppSendService.deliverByWhatsApp`** (D1). Consent, how-often and spend are
  checked in one transaction; a utility send skips only how-often. A first offer (audience Q34) takes its once-ever claim
  in place of consent, after the template and how-often, so a skip leaves it unclaimed; Send held asks the claim still holds.
- **How-often counts under the buyer's advisory lock** (`marketing-touch.repository.ts`), and a touch is written
  only by a queued marketing send or an admitted marketing email (hub-marketing D2), so no race passes the rule.
- **Spend is reserved by one conditional statement** (`messaging-spend.repository.ts`): two senders at the limit
  cannot both pass. All amounts are integer paise; rates are whole paise, rounded up (`rates.ts`).
- **The shop is told once a month at the limit by the port** (hub-marketing Q5): the claim on `limitNoticeAt`
  enqueues `campaigns.limit-notice` in the send's transaction; `limit-notice.service.ts` emits the hub's
  `spending-limit` and answers its still-open check.
- **A held send keeps its row** and is released only by Send held, oldest first, re-running every check.
- **Every settings change is audited in its own transaction** (D7).
- **A queued row is sent by `campaigns.wa-send`, enqueued in the transaction that queued it** (D2). The row's state is the
  lock (QUEUED → CLAIMED by one conditional update); Meta is called outside any transaction, through channels'
  `whatsAppPort.sendTemplate`, which only this domain may import (module-boundaries). Only Meta's "nothing went" is
  tried again; a lost answer is UNCERTAIN and never re-sent (ADR-0090).
- **Spend settles once, from Meta's status** (Q11): the row's `settledAt` is claimed first, then the month's reservation
  is released and the actual added in one statement. A status never moves a row back.
- **A send goes in an approved template, priced as Meta categorised it** (R7, Q14): the buyer's language, else
  English; none is skipped `NO_TEMPLATE`, nothing reserved.
- **Products go only as the shop's live WhatsApp catalogue has them** (whatsapp-sending Q32): a send naming
  `productIds` is skipped `NO_PRODUCTS` when none is there, and the send job names only those still there, as retailer
  ids, read through `whatsAppPort.onWhatsApp`; only the `bb_products` starter has the products button.
- **A template is submitted from its row** (D5): the unique (shop, name, language) is the idempotency, Meta is called
  outside any transaction, a lost answer stays SUBMITTING until the daily look finds it at Meta or asks again an hour
  on. Hindi starters go only once `HINDI_REVIEWED_ON` is set (Q26).
- **A campaign is confirmed once, at the version and count the shop reviewed** (whatsapp-campaigns D3, Q3): the state
  change, the recipient snapshot and the run job commit in one transaction; more qualifying than the button showed is
  refused, and the run never sends to more than `confirmedCount`.
- **A campaign's run claims before it sends** (whatsapp-campaigns D4, Q21): recipients PENDING → SENT, 20 at a time,
  under the campaign's row lock and never past `confirmedCount`, then `deliverByWhatsApp` with a key per (campaign,
  contact), so a crash resumes from the rows and repeats no one. Stop and cancel turn PENDING to NOT_SENT in their own
  transaction: only a batch already claimed goes after them.

## Structure
| Path | Holds |
|---|---|
| `campaigns.types.ts` | Closed sets, the port's input and answers, settings DTOs, words |
| `rates.ts` | The dated India rate table and the estimate |
| `messaging-rules.ts` | IST windows, the how-often rule, defaults and settings refusals: the pure rules |
| `whatsapp-send.service.ts` | `deliverByWhatsApp`, `whatsAppCounts`, `sendHeld`, `withdrawHeld`, `spendThisMonth`, `atLimit` |
| `marketing-email.service.ts` | `admit`: a marketing email's consent and its touch under the same how-often rule (hub-marketing D2) |
| `whatsapp-delivery.service.ts`, `wa-send.job.ts` | The send job's step for one row, Meta's statuses matched by our row id, and settlement (D2) |
| `campaigns.jobs.ts` | The worker's registrations: the send job, the limit notice, the campaign run, `campaigns.submit-starters`, the `message-status` and `template-status` sinks |
| `templates.ts` | What a template may be (Q5), Meta's shape with named blanks (Q22), Meta's words in ours, and the starter set: pure |
| `whatsapp-template.service.ts` | `list`, `create`, `archive`, `reconcile` (starters and the daily look), `statuses`, `approvedFor` |
| `whatsapp-template.repository.ts` | The one writer of `WhatsAppTemplate` |
| `order-updates.service.ts` | The Order updates card: its state, price and this month's sends (order-updates R1) |
| `messaging-settings.service.ts` | `get`, `limitSet`, `hoursFor`, `setLimit`, `setHours`, `setAdvanced`, `setOrderUpdates` |
| `messaging-settings.repository.ts` | The one writer of `MessagingSettings` |
| `messaging-spend.repository.ts` | The one writer of `MessagingSpend` |
| `whatsapp-send.repository.ts` | The one writer of `WhatsAppSend` |
| `marketing-touch.repository.ts` | The one writer of `MarketingTouch` |
| `campaign.types.ts` | A campaign's states, its draft, review and words (whatsapp-campaigns D1) |
| `campaign.service.ts` | `list`, `get`, `create`, `edit`, `review`, `confirm`, `stop`, `cancel`, `sendLate`, `report`: a draft to a snapshot and its run job (D2, D3, Q13) |
| `campaign-review.service.ts` | `evaluate`: the list read now, skips by reason, the estimate against the month (D2, Q5) |
| `campaign-report.service.ts` | `of`: the report's figures from recipients and their sends (whatsapp-campaigns D5) |
| `campaign-run.job.ts`, `campaign-run.service.ts` | `campaigns.run`'s spec and its run: late, claim, send, finish (D4) |
| `campaign.repository.ts` | The one writer of `Campaign` and `CampaignRecipient` |
