# Contracts — audience

- **Verified:** 2026-12-01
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
