# CLAUDE.md — audience domain

- **Verified:** 2026-12-06
- **Covers:** `server/audience/**`

> Read the project-wide rules first: [`/CLAUDE.md`](../../CLAUDE.md). Requirements are in
> [docs/specs/social-selling/consent-core/](../../docs/specs/social-selling/consent-core/); every decision is in its `decisions.md`.

## Purpose
A shop's contacts and their marketing consent: who said yes to whom, on which channel, when, and how we know.
It answers one question for the platform, *may this sender message this person on this channel?*

## Boundaries
**Owns:** `Contact` (one person known to one shop), `ConsentEvent` (the append-only log), `Consent` (its
current-state projection) and `StopMarker` (what a deletion request leaves), and `ContactList` with its `ContactListMember`s (a shop's named lists), `ContactImport` with its `ContactImportMember`s (a file of contacts and who it named), `FirstOfferRun` (a shop's first offer and its daily pace), and `BackInStockRequest` (a buyer's "Tell me when it's back", product-answers D5). **Does not own:** sending, counting sends or caps (campaigns), the chat (inbox).

## Rules
- **A contact belongs to one shop** (R1). A shop is answered, and may record, only about its own contacts;
  `PLATFORM_SENDER` is Bhendi Bazaar's own consent and never shows in a shop's history (parent Q27).
- **Not yet is the absence of a row** (Q7). Only OPTED_IN and STOPPED are stored.
- **The projection is written only with its event, in one transaction, under the row's advisory lock**
  (`consent.repository.ts`). `ConsentEvent` is never updated.
- **An upload never revives a STOP** (R5); every other opt-in source may (`consent-rules.ts`).
- **Every marketing sender calls `audienceService.may` inside its own transaction** (D2), so a STOP
  committed first wins.
- **Only the buyer's own whole message is a keyword** (D3, Q5): `readKeyword` takes the word alone or with the shop's
  code, never inside a sentence; echoes of the shop's messages reach no audience sink. A keyword's change is idempotent
  on its message id (`recordedFromMessage`, under the consent lock), and only a change gets the one confirming reply.
- **The phone book never overwrites the shop's words or a choice** (D4, Q1): a synced name fills only an empty or
  synced one; a removal deletes only a contact with no conversation, consent history, first offer or marketing send
  (`deleteIfUnused`, under the consent lock), else marks it. A keyword changes every contact the person is held as.
- **A shop's number leaves masked** (audience Q19): a row carries its last four digits; the whole number only through
  `revealNumber`, whose audit entry commits with the read. No export exists.
- **A list is never a copy of who may be messaged** (audience Q17): its count and its members are read at use, opted in
  on WhatsApp only; a picked list holds only the shop's own contacts (the insert's own `orgId` check).
- **A first offer is claimed before it is sent, once ever** (D5): `claimFirstOffer` is a conditional update, taken by
  campaigns' port in the send's own transaction (audience Q34). A run never sends past the count Send confirmed, nor past
  100 an IST day (`reserveSlot`, one statement), and one runs per shop at a time (a partial unique index).
- **A deletion request leaves only stop markers** (D6, Q10): the phone as an HMAC under `CONTACT_HASH_KEY`, which is
  never rotated. **Anything that creates a contact from an upload or a phone sync checks `forgottenAmong` or
  `isForgottenBsuid` first,** reading on its transaction after
  `stopMarkerRepository.holdAgainstForget(tx, "shared")`, which a deletion request holds exclusively, so none lands
  between the check and the write (Q39). Consent history past three years after its contact's last change is deleted by the
  daily retention pass, except the event a STOP stands on (Q16).

## Structure
| Path | Holds |
|---|---|
| `consent.types.ts` | The closed sets, `MayAnswer`, the DTOs |
| `consent-rules.ts` | `answerMay`, `nextConsent`: the pure rules |
| `audience-view.service.ts`, `audience-view.types.ts` | The Customers page's reads: figures, chips, the masked rows, a contact, the phone's contacts line, and Show, audited in its own transaction (audience R1, R6, R7) |
| `audience.service.ts` | `may`, `recordOptIn`, `recordStop`, `history`, `isShopContact`, `languageOf`, `whatsAppAddress`, `whatsAppConsentForChat`, `storeButtonText`, `storeButton`, `claimFirstOffer`, `holdsFirstOffer`, `recordBackInStockRequest`, `forgetRequests`, `forgetPerson`, `forgottenAmong`, `isForgottenBsuid`, `retention` |
| `first-offer.ts` | The first offer's button payloads, IST days and pace: pure |
| `first-offer.types.ts`, `first-offer.service.ts`, `first-offer.job.ts` | The first offer (audience D5, A6): `view` for the Grow card and sheet, `start`, and the `audience.first-offer` job's day |
| `first-offer-run.repository.ts` | The one repository of `FirstOfferRun` |
| `consent-keywords.ts` | `readKeyword` and the confirming replies' words, in English and Hindi |
| `audience-intake.service.ts` | Keyword messages and phone-book changes into contacts and consent |
| `checkout-opt-in.service.ts` | A paid order's ticked checkout box into consent for each shop and the platform (audience D1), from the `audience.checkout-opt-in` job |
| `audience.sinks.ts` | Registers the two sinks after the inbox's (imported by `audience.jobs.ts`) |
| `phone-hash.ts` | The stop marker's keyed phone hash |
| `audience.jobs.ts` | Registers the retention pass, the checkout opt-in job, the import job, the first-offer job, the sinks and the forgetter, which on WhatsApp also runs `forgetPerson` (meta-foundation Q11) (imported by the worker) |
| `contact-list.service.ts`, `contact-list.types.ts` | Lists by filter or picked; counted and read for campaigns only through members opted in on WhatsApp now (audience R5, D4) |
| `contact-import.ts`, `contact-import.types.ts`, `contact-import.service.ts`, `contact-import.job.ts` | Files of contacts: column guess and row reading (pure), preview, Add, and the `audience.import-contacts` job (audience R4, D3) |
| `contact-import.repository.ts` | The one repository of `ContactImport` and `ContactImportMember` |
| `contact.repository.ts` | The one repository of `Contact` |
| `contact-list.repository.ts` | The one repository of `ContactList` and `ContactListMember` |
| `consent.repository.ts` | The one writer of `ConsentEvent` and `Consent` |
| `stop-marker.repository.ts` | The one repository of `StopMarker` |
| `back-in-stock.repository.ts` | The one repository of `BackInStockRequest` |
