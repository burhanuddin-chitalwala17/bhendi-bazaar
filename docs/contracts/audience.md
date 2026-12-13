# Contracts — audience

- **Verified:** 2026-12-04
- **Covers:** `server/audience/*.types.ts`

The audience shapes other domains call. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## social-selling/consent-core

Consent per (contact, sender, channel) (`server/audience/consent.types.ts`, D1, D2). A sender is a shop's org id
or `PLATFORM_SENDER`; channels are `CONSENT_CHANNEL` (WHATSAPP, EMAIL).
**`audienceService.may(sender, contactId, channel, tx?)`** answers **`MayAnswer`**: `{ yes: true }` or
`{ yes: false, reason }`, `reason` one of `MAY_REASON` (NOT_OPTED_IN, STOPPED, NO_CHANNEL). Every marketing
sender asks it inside its own transaction. **`recordOptIn`** and **`recordStop`** take
**`ConsentChangeInput`** (`sender`, `contactId`, `channel`, `source`: one of `CONSENT_SOURCE`, `evidence`: the
order, message, file or attestation as a JSON object) and an optional `tx`, and answer
**`ConsentChangeResult`** (`changed`, `state`); `changed: false` when the state already held or an upload met a
STOP. A shop's id on another shop's contact is 404. **`history(orgId, contactId, limit?)`** answers
**`ConsentHistoryEntryDTO[]`** (`channel`, `change`, `source`, `evidence`, `at`), newest first. **`isShopContact(orgId, contactId, tx?)`** answers whether the contact is that shop's own.
**`ConsentHistoryEntryDTO[]`** (`channel`, `change`, `source`, `evidence`, `at`), newest first.

**`claimFirstOffer(orgId, contactId, tx?)`** answers `true` once ever per contact, to the one caller that set its
`firstOfferAt` (D5, Q11): only the shop's own contact with no WhatsApp answer for that shop. The first offer's buttons
carry **`firstOfferPayload(answer, contactId)`** (`FO_YES:<id>`, `FO_STOP:<id>`, `FIRST_OFFER_ANSWER`), read back by
**`parseFirstOfferPayload`**, which answers `null` for anything else (`server/audience/first-offer.ts`).
**`holdsFirstOffer(orgId, contactId, tx?)`** answers whether a claim taken still stands (`firstOfferAt` set, no WhatsApp
answer since): campaigns asks it when Send held releases a first offer (audience Q33).
**`forgetPerson(PersonRef)`** (`phoneE164` and/or `bsuid`) deletes the person's contact at every shop with its
consents and history, leaves a stop marker per sender that held them on each channel, and answers **`ForgetResult`**
(`contacts`, `markers`); idempotent. **`forgottenAmong(sender, phonesE164)`** answers the subset a deletion request
removed from that sender, skipping numbers not in E.164, and **`isForgottenBsuid(sender, bsuid)`** the same for a
business-scoped id: an upload and the phone-contact sync both check them before creating a contact (D6, Q10, Q13).

Audience reads two neutral facts (`server/shared/social-events/facts.ts`), after the inbox: **`inbound-message`** on
WhatsApp, where a whole message that is a keyword (`readKeyword`, `KEYWORD` in `server/audience/consent-keywords.ts`)
or a first offer's button changes that shop's WhatsApp consent with the message id as evidence and sends one
confirming reply through inbox; and **`contact-change`**, where an add or edit makes a Not yet contact (source
`PHONE_SYNC`) and a removal deletes it only when it has no conversation, consent history, first offer or marketing
send, else sets `removedFromPhoneAt` (D3, D4, Q1, Q17–Q19). A HINDI or ENGLISH sets `language` and `languageSetAt`.

## social-selling/audience

The Customers page's reads (`server/audience/audience-view.types.ts`, `audienceView` in `audience-view.service.ts`),
the shop's own consents only. **`figures(orgId)`** answers **`AudienceFiguresDTO`** (`whatsapp`, `email`: opted in
on each; `contacts`). **`page(orgId, ContactPageQuery)`** (`chip`: one of `AUDIENCE_CHIP`, `q`: a name or the
number's last digits, `page`, `pageSize` ≤ 100) answers **`ContactPageDTO`** (`rows`, `total`, `page`, `pageSize`);
a **`ContactRowDTO`** carries `phoneLast4`, never the number (Q19), and `whatsapp`/`email` as a `CONSENT_STATE` or
null for Not yet. **`contact(orgId, contactId, allHistory?)`** answers **`ContactDetailDTO`** (the row, its last ten
history entries or all, `moreHistory`); another shop's is 404. **`revealNumber(orgId, userId, contactId)`** answers
the full number only after writing `NUMBER_VIEWED` to the audit trail in the same transaction (A5).
**`phoneContacts(orgId)`** answers **`PhoneContactsDTO`** (`state`: `PHONE_CONTACTS`, `count`) or null when the
shop's WhatsApp number is not on the Business app, from channels' **`whatsAppContactSync(orgId)`**
(`WhatsAppContactSyncDTO`: `coexistence`, `settingUp`, `syncStartedAt`; D7).

Audience handles **`audience.checkout-opt-in`** (`server/shared/jobs/checkout-opt-in.job.ts`, D1, Q8): for each shop in
the paid order it finds or makes the buyer's contact (by phone, else email; source `ORDER`) and records an opt-in for
that shop and for `PLATFORM_SENDER` on WhatsApp (when the phone is valid) and email (when there is one), source
`CHECKOUT_BOX`, evidence `{ orderId, version }`; a STOP recorded since `tickedAt` is left standing, and a repeat changes nothing. A YES carrying the shop's
code (**`audienceService.storeButtonText(code)`**; **`storeButton(orgId)`** answers the connected number's `wa.me`
digits and that text, or null), as the store page's "Get offers on WhatsApp" pre-fills it (Q10), is recorded with source `STORE_BUTTON`.

**Lists** (unit 3; `server/audience/contact-list.types.ts`, `contactListService` in `contact-list.service.ts`; D4,
Q17, Q21). A **`ContactList`** is `FILTER` (a **`ListFilter`**: `categoryIds` bought from, `wishlisted`,
`orderedWithinDays`, `importId` "From file", combined with AND) or `PICKED` (its `ContactListMember`s, the shop's own contacts only, at most
`MAX_PICKED` per call). Every count and read is of members **opted in on WhatsApp now** (Q17).
**`lists(orgId)`** answers **`ContactListDTO[]`** (`optedIn`; `picked`, null for a filter list). **`countFilter`**,
**`createFilter`**, **`createPicked(orgId, name, ListSelection)`** and **`addToList`** (404 for another shop's or a
filter list) back `POST /api/org/[orgId]/audience/lists`, `…/lists/count` and `…/lists/[id]/members`
(`src/lib/validation/schemas/audience-list.schema.ts`); a **`ListSelection`** is `contactIds` or the page's
`chip`/`q`, resolved on the server. **`listMembersMayReceive(orgId, listId)`** answers the contact ids for
whatsapp-campaigns D2, read again at every call; each send still asks `may`. **`listReach(orgId, listId)`** answers a
**`ListReach`** `{ mayReceive (those ids), notOptedIn, stopped }` for the campaign review (whatsapp-campaigns R2, Q5);
a filter list's rest is always 0. A filter reads checkout's
**`shopBuyersService.keys(orgId, { categoryIds?, since? })`** and wishlist's **`saverKeys(orgId)`** (identity's
**`profileService.reachOf(userIds)`**): `{ phones (E.164), emails (lower-cased) }`, nothing else (Q29). **`audienceService.namesOf(orgId, contactIds)`** answers a `Map` of the shop's own contacts to their name (or null), for a campaign's customer-name blank.

**Files** (unit 4; `contact-import.types.ts`, `contactImportService` in `contact-import.service.ts`; D3, Q15, Q30).
`POST /api/org/[orgId]/audience/imports/preview` and `…/imports` take a multipart `file` (.csv/.xlsx, read by catalog's
bulk `parseSheet`) and an optional `columns` **`ColumnMatch`** (`audience-import.schema.ts`). **`preview`** answers
**`ImportPreviewDTO`** (counts, the stopped among them, five rows masked to their last four digits) and writes nothing;
**`start`** keeps the valid rows on a **`ContactImport`** and enqueues **`audience.import-contacts`**, which adds them
500 at a time as Not yet contacts (source `UPLOAD`), skipping anyone forgotten, never touching consent.
**`forOrg(orgId)`** answers **`ContactImportDTO[]`** for "From file".

**First offer** (unit 5; `first-offer.types.ts`, `firstOfferService` in `first-offer.service.ts`; D5, A6, Q33, Q34).
`POST /api/org/[orgId]/audience/first-offer` takes `{ productId, count }` (`audience-first-offer.schema.ts`) and answers
201 **`FirstOfferRunDTO`** (`id`, `state` RUNNING|DONE, `total`, `sent`, `yes`, `stop`, `noAnswer`); 409 when WhatsApp
is not connected, the limit step is unanswered, the `bb_first_offer` starter is not approved, no one is left, more
qualify than `count`, or a run is going; 404 for a product not the shop's or not on sale. **`view(orgId)`** answers
**`FirstOfferDTO`** (`eligible`, the latest `run`, `connected`, `storeButtonOn` (the shop's switch for the store button, Q40), `blocked` one of `FIRST_OFFER_BLOCK`, `pricePaise`,
`estimatePaise`, `usedPaise`, `limitPaise`, `doneBy`, `products`, `preview`). The run's job **`audience.first-offer
{ orgId, runId }`** sends up to `FIRST_OFFER_PER_DAY` (100) an IST day through `deliverByWhatsApp` (purpose
`FIRST_OFFER`, `sourceRef` `first-offer:<runId>`, key `first-offer:<runId>:<contactId>:<IST day>`, quick replies
`FO_YES:<id>`, `FO_STOP:<id>`), never past `total`, then re-enqueues itself for the next IST morning; a lost
connection or template ends it. **`holdsFirstOffer`** and **`unclaimFirstOffer(orgId, contactId, tx?)`** serve the
port's release of a held first offer.

**Back-in-stock requests** (product-answers unit 2, D5, Q3). **`audienceService.recordBackInStockRequest(BackInStockRequestInput)`**
(`consent.types.ts`: `{ orgId, productId, platform, personKey, evidence: { messageId, at } }`) keeps one
**`BackInStockRequest`** per (shop, product, platform, person), the tap as its consent for that one message; answers
whether it was new. The caller has checked the product is the shop's. A Meta deletion request removes a person's
requests through the `audience` forgetter (`forgetRequests`). Read by notification-hub's demand-alerts once built.

## A chat's contact (inbox-whatsapp unit 2)

`audienceService.contactForChat(orgId, { bsuid, phoneE164 })` answers the shop's contact a WhatsApp chat is with (the
scoped id's first, else the number's), or null. A read: it fills and makes nothing.

`audienceService.whatsAppConsentForChat(orgId, { bsuid, phoneE164 })` answers **`ChatConsentDTO`** (`consent.types.ts`:
`state` — `CONSENT_STATE` or null — and `since`, the ISO time that state began, or null): that contact's WhatsApp consent with
this shop. Both null is Not yet, as is a chat the shop holds no contact for. It names no contact and no number. Read by
the inbox details panel (inbox-core Q30).
