# whatsapp-catalogue-import unit 3 — unreadable catalogue and the card's Catalogue step

- **Status:** done
- **Commit:** `whatsapp-catalogue-import unit 3: …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q12, Q13 added (implemented). Q3, Q4, Q5 stay decided (built in U1 by reuse, never flipped).

## What changed
- `channel-import.service.ts` `runRead`: a WhatsApp read refused with 403/404 moves the settle `null → UNREADABLE`;
  a finished read moves `null` or `UNREADABLE` to `OPEN`/`DONE` (Q12).
- `whatsapp-catalogue/settle-done.service.ts` `skip(orgId)` + `POST …/channels/whatsapp/settle/skip` (Social selling):
  claims `UNREADABLE → PUSHING` and queues `channels.catalogue-replace` with `skipped: true`, once. The replace
  payload gained optional `skipped`; `whatsappCatalogue.handOver(id, now, skipped)` reopens `UNREADABLE` instead
  of `OPEN` when it ends without a sync.
- `WhatsAppCardDTO.settle` `{ state, toSettle }` [CONTRACT] (`docs/contracts/channels.md`); the checklist's
  Catalogue step ticks at settle `DONE`. `overview` counts `toSettle` only while `OPEN`.
- Card: Catalogue step reads "Catalogue · N items to settle" (links to the WhatsApp Listings page), "Catalogue · all
  in your catalogue", or "We couldn't read your WhatsApp catalogue" with `WhatsAppUnreadable` under the checklist
  (Use the bulk sheet → Products › Bulk, Skip). Copy in `WHATSAPP_SETTLE`.
- `instagramCard` moved from `channel-connection.service.ts` to `instagram-card.ts` (pure): the service was over 25 KB.
  It is now ~23.7 KB.

## Seams for the next units
- **whatsapp-catalogue U4 (card line):** `card.settle` is there; `catalogueDone` is settle DONE today — refine with
  its own counts if "every product in the catalogue" should mean more.

## Surprises
- If Meta refuses begin's own count read too (same permission), begin returns `failed` and the catalogue is never
  kept; a Skip's hand-over then throws "not begun" until its 8 retries run out and the settle stays PUSHING
  (the U2 surprise, now reachable from Skip). Not covered by any unit.
- `npx prettier` has no project config here: running it reformats whole files. Don't.

## How to verify
`npx vitest run tests/unit/whatsapp-card.test.tsx tests/integration/whatsapp-catalogue-import.test.ts
tests/integration/whatsapp-catalogue-handover.test.ts`, then `npm run gate`. Full `npm run test:integration`
green (157 files, 1 skipped).
