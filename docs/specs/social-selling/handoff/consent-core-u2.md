# consent-core unit 2 — keyword sink with replies; contact sync sink

- **Status:** done
- **Commit:** `consent-core unit 2: keyword and contact sync sinks [CONTRACT] [MIGRATION]` (this commit)
- **Verified:** 2026-12-01

## What changed
- `server/audience/consent-keywords.ts`: `readKeyword(text, shopCode)` (the whole message, optionally followed by
  the shop's `Org.code`), `languageOfText`, `LANGUAGE_OF`, and the confirming replies word for word from ux.md.
- `server/audience/audience-intake.service.ts`: `keywords` (inbound WhatsApp → consent, one transaction under each
  consent's lock, idempotent on the message id; first-offer buttons `FO_YES/FO_STOP:<id>` too) and
  `contactChanges` (phone book → Not yet contacts; removal deletes only an unused contact, else marks it).
- `server/audience/audience.sinks.ts`: two sinks at order 10 (after the inbox's 0), imported by `audience.jobs.ts`.
- `contact.repository.ts`: `forChat` (answers every contact the person is held as), `languageOf`,
  `createFromChat`, `setLanguage` (newer-than-last-switch only), `syncFromPhone`, `idByPhone`, `deleteIfUnused`,
  `markRemovedFromPhone`. `consent.repository.ts`: `recordedFromMessage`.
- inbox: `inboxSendService.sendAutomaticToPerson` (DM thread by person key) and `inboxRead.hasConversationWith`.
- Migration `20261130210000_contact_phone_sync_and_language`: `Contact.removedFromPhoneAt`, `Contact.languageSetAt`.
- `tests/unit/file-cohesion.test.ts`: the intake service is RECORDED (catalog, channels, inbox) with its reason.
- Decisions: Q1, Q5 (rewritten in place: ux.md's reply words), Q9, Q12 implemented; new Q17–Q19.

## Seams the next units build on
- audience U2 (store button) pre-fills `YES <Org.code>`; `readKeyword` already accepts it.
- `removedFromPhoneAt` is what audience's Contacts page shows as "removed from your phone".
- A first offer's buttons are read here; consent-core U3's `claimFirstOffer` is the send side.

## Surprises
- Q5's reply wording differed from ux.md's signed-off copy deck; ux.md won (Q17), Q5 rewritten with "was:".
- The review found: a STOP could leave the number's contact opted in when the shop held the person under two
  contacts; a phone removal could delete a contact already sent its first offer; a replayed HINDI could undo a
  later ENGLISH. All three fixed, each with a test and a recorded mutation.
- Local Postgres stopped twice during the session; `service postgresql start` and rerun.
- `adminOrgService.summariesFor` is the only org name/code read available; a public org read would fit better.

## How to verify
`env -u MIGRATE_DATABASE_URL -u CREDENTIAL_KEYS DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/consent-keywords-sync.test.ts tests/unit/consent-keywords.test.ts`
(12 integration, 4 unit).
