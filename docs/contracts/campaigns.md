# Contracts — campaigns

- **Verified:** 2026-12-04
- **Covers:** `server/campaigns/*.types.ts`

The campaigns shapes other domains call. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## social-selling/whatsapp-sending

The WhatsApp send port (`server/campaigns/campaigns.types.ts`, D1, Q12).
**`whatsAppSendService.deliverByWhatsApp(input)`** takes **`DeliverByWhatsAppInput`** (`orgId`, `contactId`,
`template`: `{ name, language }` with `language` one of `TEMPLATE_LANGUAGE`, `values`: the template's blanks as a
JSON object, `purpose`: one of `SEND_PURPOSE` (MARKETING, UTILITY, FIRST_OFFER), `sourceRef`, `idempotencyKey`,
optional `quickReplies`: payloads for the template's quick-reply buttons by index, kept on the row and sent with it,
optional `productIds`: our product ids, at most 30, for a template with a products button, Q32) and answers
**`DeliverAnswer`**: `{ outcome: SENT_QUEUED, sendId, estimatePaise }`, `{ outcome: SKIPPED, sendId, reason }` with
`reason` one of `SKIP_REASON` (NOT_OPTED_IN, STOPPED, NO_CHANNEL, HOW_OFTEN, NO_TEMPLATE, FELL_TO_EMAIL, ALREADY_OFFERED, NO_PRODUCTS), or `{ outcome: HELD, sendId, reason,
tellShop }` with `reason` one of `HELD_REASON` (LIMIT, LIMIT_NOT_SET); `tellShop` is true on the month's first hold at
the limit. The port has already told the shop (the `campaigns.limit-notice` job,
enqueued with the claim, emits the hub's `spending-limit`; hub-marketing Q5): a caller need do nothing with it, and the field stays for callers that count. A repeated `idempotencyKey` for the shop answers the first call's outcome. A UTILITY send skips the
how-often rule only. A FIRST_OFFER send (audience Q33) asks no consent: after the template and how-often it takes the
contact's once-ever `claimFirstOffer` in the transaction (a release from Send held asks `holdsFirstOffer`), skipped
`ALREADY_OFFERED`, or `STOPPED` for a stopped contact, when it cannot; otherwise it is marketing (touch, spend). The send goes in the shop's approved, unarchived template of that `name`: the buyer's language,
else `template.language`, else English (R7); none is SKIPPED `NO_TEMPLATE`. Given `productIds`, a send none of whose products is in the shop's
live WhatsApp catalogue is SKIPPED `NO_PRODUCTS` before anything is reserved; the worker names only those still there
when it goes, as catalogue retailer ids in one multi-product section, and fails one with none left `NO_PRODUCTS` without
calling Meta (Q32). It is priced and reserved at that
template's `category` as Meta last said, not at `purpose` (Q14). **`whatsAppCounts(orgId, contactId)`** answers **`TouchCounts`** (`today`, `week`): marketing
touches in the IST day and the IST week from Monday, across channels.
**`sendHeld(orgId, actorId)`** answers **`SendHeldResult`** (`queued`, `skipped`, `stillHeld`).
**`withdrawHeld(orgId, sendId)`** moves a held send to SKIPPED `FELL_TO_EMAIL` when its message went by email instead,
so Send held never repeats it, and answers false when a release moved it first (notification-hub/hub-marketing D1, Q3).
**`marketingEmailService.admit(orgId, contactId, sourceRef)`** answers **`EmailAdmission`**: `{ admitted: true, to }`
or `{ admitted: false, reason }` with `reason` one of `SKIP_REASON`. It asks email consent, then counts one EMAIL touch
under the same buyer lock and how-often rule as WhatsApp; a repeated `sourceRef` is admitted again without a second
touch (hub-marketing D2). Another shop's contact is refused as not found.
A queued send is taken to Meta by the worker (D2): its row moves on to SENT, DELIVERED, READ, FAILED with
`failReason` one of `WA_FAIL_REASON` (NOT_ON_WHATSAPP, NOT_DELIVERED, LIMIT, NO_NUMBER, NOT_CONNECTED, REFUSED, NO_PRODUCTS), or
UNCERTAIN when Meta's answer was lost; its reservation settles once to what Meta charged (Q11, Q23, Q24).
**`spendThisMonth(orgId)`** answers **`MonthSpendDTO`** (`month`, `spentPaise`, `reservedPaise`, `limitPaise`,
`heldCount`). **`atLimit(orgId, now?)`** answers whether every paid send is held this IST month: the limit step
unanswered, or spent + reserved at or over the limit (`atSpendingLimit` in `messaging-rules.ts`, the one rule; demand-alerts Q23).

Messaging settings (D4, D6). **`messagingSettingsService.get(orgId)`** answers **`MessagingSettingsDTO`**
(`limitPaise`, `limitSet`, `hours`: `ShopHours`, `orderUpdatesOnWhatsApp`, `alerts`: `AlertSwitches`, `version`, and Advanced: `howOftenDay`, `howOftenWeek`,
`greetingDelaySeconds`, `botPauseHours`, `alertsPerProductPerDay`). **`limitSet(orgId)`** answers whether the shop
answered the limit step; **`hoursFor(orgId)`** answers **`ShopHours`**: each of `WEEKDAYS` to `{ open, close }`
("HH:MM", IST) or null for closed. **`setLimit`** (paise, at least `MIN_LIMIT_PAISE`, or null for No limit),
**`setHours`** and **`setAdvanced`** take `(orgId, actorId, value, expectedVersion?)`, refuse with a 400 naming the field, audit the
change, and answer the settings; given `expectedVersion`, a save from a form that read an older version is refused with a 409 (Q21).
The limit is at most `MAX_LIMIT_PAISE`. **`messagingPageService.page(orgId)`** answers **`MessagingPageDTO`** (settings, `spend`,
`spendState`: `SPEND_STATE`, `marketingLeft`, `heldPaise`, `connected`, `rating`: `NUMBER_RATING` or null, `approvedTemplates`, `defaults`) for
Shop details → Messaging (R8). **`setOrderUpdates(orgId, actorId, on)`** sets the Order updates switch (order-updates R1).
**`setAlert(orgId, actorId, alert, on)`** sets one of `BUYER_ALERT` (`priceDrop`, `backInStock`, `cartLeft`, `auctions`),
merged in one statement; an alert never set is off (demand-alerts R1, D4). **`nextOpening(hours, now)`** (`messaging-rules.ts`)
answers `now` inside the hours, else the next opening, or null when no day has hours.
**`orderUpdatesService.card(orgId)`** answers **`OrderUpdatesCardDTO`** (`state`: `ORDER_UPDATES_STATE`, `pricePaise`,
`sent`, `costPaise`: this IST month's sends with `sourceRef` starting `ORDER_UPDATE_SOURCE`); **`set(orgId, actorId, on)`**
refuses turning on before WhatsApp is connected (409) and answers the card. **`whatsAppSendService.reached(orgId, sendId)`**
answers whether Meta delivered (or the buyer read) a send.

Templates (D5, Q5, Q7). **`whatsAppTemplateService.list(orgId)`** answers **`TemplateDTO[]`** (`id`, `name`, `language`,
`category`: one of `MESSAGE_CATEGORY`, `status`: one of `TEMPLATE_STATUS` (SUBMITTING, IN_REVIEW, APPROVED, REJECTED,
PAUSED, DISABLED), `rejectionReason` (≤300 characters), `pricePaise`, `starterKey`: one of `STARTER_KEY` or null,
`content`: **`TemplateContent`** (`header`, `body` with blanks as `{{CUSTOMER_NAME}}` from `TEMPLATE_BLANK`, `footer`,
`buttons`: `TemplateButton`s, QUICK_REPLY, URL, or PRODUCTS on the `bb_products` starter only), `archived`). **`create(orgId, actorId, NewTemplateInput)`** (`title`, `language`, `category`, `header`,
`body`, `buttons`) refuses with a 400 in ux.md's words, or a 409 for a name already used in that language, audits, and
answers the template, In review once Meta took it. **`archive(orgId, actorId, id)`** archives it and deletes it at
Meta. Starters are submitted by the `campaigns.submit-starters` job, queued at connect and daily per connected number.

## Templates in a chat (inbox-whatsapp unit 2)

`whatsAppTemplateService.forChat(orgId, { customerName, shopName })` answers `ChatTemplateDTO[]`: approved, live
templates with no products button whose every blank is the buyer's name or the shop's, filled (`preview`, `values` keyed by the lower-cased
blank, as `deliverByWhatsApp` takes them) and priced (`pricePaise`). A template with any other blank, or the buyer's
name when the chat has none, is left out.

## social-selling/whatsapp-campaigns

A campaign (`server/campaigns/campaign.types.ts`, D1–D3, Q3, Q5). **`campaignService`**: `create(orgId, actorId,
CampaignDraftInput)`, `edit(orgId, id, version, CampaignDraftInput)` (until it starts; a SCHEDULED one returns to DRAFT
and loses its snapshot; a stale version is 409), `review(orgId, id)` answers **`CampaignReviewDTO`** (`listSize`,
`willGet`, `skipped { notOptedIn, stopped, howOften }`, `category`, `pricePaise`, `estimatePaise`, `month { spentPaise,
reservedPaise, limitPaise, limitSet }`, `overLimitPaise`, `wouldHold`, `connected`) and writes nothing, and
`confirm(orgId, id, actorId, { version, count, at: "now" | "scheduled" })` writes the recipient snapshot and enqueues
`campaigns.run { orgId, campaignId, version }` (now, or `startAfter` the draft's `scheduledAt`); refused 409 when more
qualify than `count`, when not connected or the limit step is unanswered. `CAMPAIGN_STATE`: DRAFT, SCHEDULED, SENDING,
STOPPED, DONE, LATE, CANCELLED; `RECIPIENT_STATE`: PENDING, SENT, SKIPPED, FAILED, NOT_SENT. Routes `POST
/api/org/[orgId]/campaigns`, `PATCH …/campaigns/[id]`, `POST …/[id]/review`, `…/[id]/send`, `…/[id]/schedule`
(`src/lib/validation/schemas/campaign.schema.ts`). Review refuses products on a template without a products button, a
products template with none, and any product not in the shop's live WhatsApp catalogue (whatsapp-campaigns Q23).
`campaignService.productChoices(orgId, picked?)` answers **`CampaignProductDTO[]`** (`id`, `name`, `onWhatsApp`): the
newest 100 products in that catalogue, and the draft's picked ones, those no longer there with `onWhatsApp` false.
`campaignService.searchProducts(orgId, term, page)` answers **`CampaignProductPageDTO`** (`products`, `total`,
`nextPage` or null): 30 at a time, by name, of the shop's unarchived products in that catalogue whose name or SKU holds
the term (Q24); `GET /api/org/[orgId]/campaigns/products?q=&page=` (Social selling) answers it.

The run (unit 2, D4, Q3, Q13, Q21): `campaigns.run` claims recipients PENDING → SENT, 20 at a time, under the campaign's
row lock, never past `confirmedCount` (SENT and held count), then asks `deliverByWhatsApp` (purpose MARKETING, `sourceRef`
`campaign:<id>`, `idempotencyKey` `campaign:<id>:<contactId>`, the campaign's `productIds` when its template has a products button); a skip or hold is SKIPPED with the port's reason and
send id. Those left once the count is reached are NOT_SENT `CONFIRMED_REACHED`; a stop or cancel marks them NOT_SENT
`STOPPED` or `CANCELLED` (`NOT_SENT_REASON`); a claim a crash left unanswered becomes what its send was, or NOT_SENT.
`whatsAppSendService.earlier(orgId, idempotencyKey)` answers an earlier call's `DeliverAnswer` or null, writing nothing. A scheduled run more than six hours past its minute turns LATE.
`campaignService.stop(orgId, id, actorId)` (SENDING only), `cancel` (DRAFT, SCHEDULED, LATE) and `sendLate` (LATE →
SENDING, a new run) answer `CampaignDTO`, 409 otherwise. Routes `POST …/[id]/stop`, `…/[id]/cancel`, `…/[id]/resume`,
no body.

The report (unit 3, D5, Q22): `campaignService.report(orgId, id)` answers **`CampaignReportDTO`** (`confirmed`, `sent`,
`delivered`, `read`, `failed`, `skipped`, `notSent` — the last three `{ total, byReason }` — `pending`, `costPaise`), read
from recipients grouped by (state, reason) and the sends of `sourceRef` `campaign:<id>` grouped by (state, failReason).
A send Meta failed stays in `sent` and counts in `failed`; `costPaise` is what Meta settled. `CAMPAIGN_CHIP` (drafts,
scheduled, sent) and `CHIP_STATES` group the tab's chips.
