# Contracts — campaigns

- **Verified:** 2026-12-02
- **Covers:** `server/campaigns/*.types.ts`

The campaigns shapes other domains call. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## social-selling/whatsapp-sending

The WhatsApp send port (`server/campaigns/campaigns.types.ts`, D1, Q12).
**`whatsAppSendService.deliverByWhatsApp(input)`** takes **`DeliverByWhatsAppInput`** (`orgId`, `contactId`,
`template`: `{ name, language }` with `language` one of `TEMPLATE_LANGUAGE`, `values`: the template's blanks as a
JSON object, `purpose`: one of `SEND_PURPOSE` (MARKETING, UTILITY), `sourceRef`, `idempotencyKey`) and answers
**`DeliverAnswer`**: `{ outcome: SENT_QUEUED, sendId, estimatePaise }`, `{ outcome: SKIPPED, sendId, reason }` with
`reason` one of `SKIP_REASON` (NOT_OPTED_IN, STOPPED, NO_CHANNEL, HOW_OFTEN, FELL_TO_EMAIL), or `{ outcome: HELD, sendId, reason,
tellShop }` with `reason` one of `HELD_REASON` (LIMIT, LIMIT_NOT_SET); `tellShop` is true on the month's first hold at
the limit. A repeated `idempotencyKey` for the shop answers the first call's outcome. A UTILITY send skips the
how-often rule only. **`whatsAppCounts(orgId, contactId)`** answers **`TouchCounts`** (`today`, `week`): marketing
touches in the IST day and the IST week from Monday, across channels.
**`sendHeld(orgId, actorId)`** answers **`SendHeldResult`** (`queued`, `skipped`, `stillHeld`).
**`withdrawHeld(orgId, sendId)`** moves a held send to SKIPPED `FELL_TO_EMAIL` when its message went by email instead,
so Send held never repeats it, and answers false when a release moved it first (notification-hub/hub-marketing D1, Q3).
**`marketingEmailService.admit(orgId, contactId, sourceRef)`** answers **`EmailAdmission`**: `{ admitted: true, to }`
or `{ admitted: false, reason }` with `reason` one of `SKIP_REASON`. It asks email consent, then counts one EMAIL touch
under the same buyer lock and how-often rule as WhatsApp; a repeated `sourceRef` is admitted again without a second
touch (hub-marketing D2). Another shop's contact is refused as not found.
A queued send is taken to Meta by the worker (D2): its row moves on to SENT, DELIVERED, READ, FAILED with
`failReason` one of `WA_FAIL_REASON` (NOT_ON_WHATSAPP, NOT_DELIVERED, LIMIT, NO_NUMBER, NOT_CONNECTED, REFUSED), or
UNCERTAIN when Meta's answer was lost; its reservation settles once to what Meta charged (Q11, Q23, Q24).
**`spendThisMonth(orgId)`** answers **`MonthSpendDTO`** (`month`, `spentPaise`, `reservedPaise`, `limitPaise`,
`heldCount`).

Messaging settings (D4, D6). **`messagingSettingsService.get(orgId)`** answers **`MessagingSettingsDTO`**
(`limitPaise`, `limitSet`, `hours`: `ShopHours`, `version`, and Advanced: `howOftenDay`, `howOftenWeek`,
`greetingDelaySeconds`, `botPauseHours`, `alertsPerProductPerDay`). **`limitSet(orgId)`** answers whether the shop
answered the limit step; **`hoursFor(orgId)`** answers **`ShopHours`**: each of `WEEKDAYS` to `{ open, close }`
("HH:MM", IST) or null for closed. **`setLimit`** (paise, at least `MIN_LIMIT_PAISE`, or null for No limit),
**`setHours`** and **`setAdvanced`** take `(orgId, actorId, value)`, refuse with a 400 naming the field, audit the
change, and answer the settings.
