# audience unit 4: Files (first offer split to unit 5)

- **Status:** done for files; **the first offer is not built** and needs a unit 5 (Q33). The runner's Pending
  table (`../build-handoff.md`) has no row for it yet: the owner adds `audience U5 | First offer and Grow card | after U4`.
- **Commit:** `audience unit 4: files of contacts [CONTRACT] [MIGRATION]` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q15 and Q30 implemented. Added Q32 (words and states building added, implemented) and Q33 (first offer
  moves to unit 5, decided).

## What changed
- Migration `20261204200000_contact_imports`: `ContactImport` (counts, the valid rows until added, CHECK on state) and
  `ContactImportMember` (cascades with its file and its contact). New tables only.
- `server/audience/contact-import{,.types,.repository,.service,.job}.ts`: `guessColumns`, `readImportRows` (E.164,
  skipped counted, duplicates merged), `preview` (counts, stopped + forgotten, 5 masked rows), `start` (row + job in one
  transaction), `run` (job `audience.import-contacts`, pages of 500, forgotten skipped, `contactRepository.fromUpload`:
  Not yet, source UPLOAD, fills only empty name/email). `forOrg` for "From file".
- `ListFilter.importId` ("From file"), applied in `filterWhere`; editor and table show it.
- Routes `POST …/audience/imports/preview` and `…/audience/imports` (multipart; `audience-import.schema.ts`), parsed by
  catalog's `parseSheet` in the route (recorded in `file-cohesion.test.ts`). Feature registry: both routes, the job (core).
- UI: `ContactImportSheet` (⋯ → Add contacts from a file, `FormDialog`), `useContactImport`, `importsApiClient`, `IMPORT_COPY`.

## Seams for unit 5 (first offer, Q33)
- The port (`whatsAppSendService.deliverByWhatsApp`) asks `may` first and skips every Not yet contact: add a first-offer
  purpose admitted on a held `claimFirstOffer` instead, still under how-often and spend.
- The port sends no quick-reply payloads: the send row and `whatsAppPort.sendTemplate` need `FO_YES:<id>` /
  `FO_STOP:<id>` (`server/audience/first-offer.ts`) so the keyword sink credits the tap.
- Then `FirstOfferRun`, the 100-a-day job, cost line, counts (D5, A6) and the Grow card (Q23).

## Surprises
- Mutation of the `QUEUED` filter in `contactImportRepository.queued` survived: a finished file's rows are emptied, so a
  replay adds nothing either way.
- Review: the page's transaction needed a timeout (500 rows ≈ 1,500 statements). Figures move once the job has run, not
  with the toast (Q32). A deletion request landing between the page's marker read and its upsert could still re-add
  that one person (narrow; closed by audience Q39).

## How to verify
`npx vitest run tests/integration/audience-imports.test.ts tests/unit/contact-import.test.ts` (7), `npm run gate`; full
`npm run test:integration` green (155 files). On a phone: Customers → ⋯ → Add contacts from a file → pick a CSV with a
Phone column → counts and 5 masked rows → Add <n> → toast. Lists → New list → From file → the file.
