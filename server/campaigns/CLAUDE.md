# CLAUDE.md — campaigns domain

- **Verified:** 2026-12-03
- **Covers:** `server/campaigns/**`

> Read the project-wide rules first: [`/CLAUDE.md`](../../CLAUDE.md). Requirements are in
> [docs/specs/social-selling/whatsapp-sending/](../../docs/specs/social-selling/whatsapp-sending/); every decision is in its `decisions.md`.

## Purpose
The one door every business-initiated WhatsApp message goes through: it asks consent, applies the shop's
how-often rule and its spending limit, and answers sent, skipped or held. It also keeps the shop's messaging
settings and what each message costs.

## Boundaries
**Owns:** `MessagingSettings`, `MessagingSpend`, `WhatsAppSend`, `MarketingTouch`. **Does not own:** contacts or
consent (audience, asked through `audienceService.may` inside the send's transaction), the WhatsApp connection
(channels).

## Rules
- **Every send goes through `whatsAppSendService.deliverByWhatsApp`** (D1). Consent, how-often and spend are
  checked in one transaction; a utility send skips only how-often.
- **How-often counts under the buyer's advisory lock** (`marketing-touch.repository.ts`), and a touch is written
  only by a queued marketing send or an admitted marketing email (hub-marketing D2), so no race passes the rule.
- **Spend is reserved by one conditional statement** (`messaging-spend.repository.ts`): two senders at the limit
  cannot both pass. All amounts are integer paise; rates are whole paise, rounded up (`rates.ts`).
- **A held send keeps its row** and is released only by Send held, oldest first, re-running every check.
- **Every settings change is audited in its own transaction** (D7).
- **A queued row is sent by `campaigns.wa-send`, enqueued in the transaction that queued it** (D2). The row's state is the
  lock (QUEUED → CLAIMED by one conditional update); Meta is called outside any transaction, through channels'
  `whatsAppPort.sendTemplate`, which only this domain may import (module-boundaries). Only Meta's "nothing went" is
  tried again; a lost answer is UNCERTAIN and never re-sent (ADR-0090).
- **Spend settles once, from Meta's status** (Q11): the row's `settledAt` is claimed first, then the month's reservation
  is released and the actual added in one statement. A status never moves a row back.

## Structure
| Path | Holds |
|---|---|
| `campaigns.types.ts` | Closed sets, the port's input and answers, settings DTOs, words |
| `rates.ts` | The dated India rate table and the estimate |
| `messaging-rules.ts` | IST windows, the how-often rule, defaults and settings refusals: the pure rules |
| `whatsapp-send.service.ts` | `deliverByWhatsApp`, `whatsAppCounts`, `sendHeld`, `withdrawHeld`, `spendThisMonth` |
| `marketing-email.service.ts` | `admit`: a marketing email's consent and its touch under the same how-often rule (hub-marketing D2) |
| `whatsapp-delivery.service.ts`, `wa-send.job.ts` | The send job's step for one row, Meta's statuses matched by our row id, and settlement (D2) |
| `campaigns.jobs.ts` | The worker's registrations: the send job and the `message-status` sink |
| `messaging-settings.service.ts` | `get`, `limitSet`, `hoursFor`, `setLimit`, `setHours`, `setAdvanced` |
| `messaging-settings.repository.ts` | The one writer of `MessagingSettings` |
| `messaging-spend.repository.ts` | The one writer of `MessagingSpend` |
| `whatsapp-send.repository.ts` | The one writer of `WhatsAppSend` |
| `marketing-touch.repository.ts` | The one writer of `MarketingTouch` |
