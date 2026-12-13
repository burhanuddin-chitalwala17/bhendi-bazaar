# whatsapp-catalogue-import unit 2 — Done pushes the settled catalogue

- **Status:** done
- **Commit:** `whatsapp-catalogue-import unit 2: …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q2 implemented; Q9, Q10 added (implemented); Q11 added (parked: "Updating · 20 of 40", stale banner, filter chips).

## What changed
- `whatsapp-catalogue/settle-done.service.ts` + `POST /api/org/[orgId]/channels/whatsapp/settle/done` (Social selling):
  claims the settle `OPEN → PUSHING` and queues `channels.catalogue-replace` in one transaction; a second tap answers
  `{ started: false }`.
- `channel-connection.repository.ts`: `markSettleFound` became `moveSettle(id, from, to, db)`; `settleState` in `ROW`.
  The file is at 25,593 bytes, 7 under the 25 KB limit: the next addition must move something out first.
- `catalogue-sync.service.ts`: `handOver` (the replace job): begin not yet run → throws to retry; SETTLING → commerce on,
  then `catalogueRepository.handOver` records matched items as Sent under the shop's WhatsApp id and left-off ones
  under `listing:<id>`, and turns the catalogue LIVE, in one transaction; then one REPLACE sync. Synced → settle DONE
  (and a sync in 5 minutes if Meta refused any); anything else reopens the settle. `settled()` removed (unused seam).
- The sync now sends and deletes by `CatalogueItem.retailerId` (R4: a matched item keeps its WhatsApp id); `openBatch`
  writes `retailerId` on insert and never changes it on conflict.
- `ChannelListingsPageDTO.settle` `{ state, sent, refused }` for WhatsApp [CONTRACT]; `docs/contracts/channels.md`.
- UI: `src/components/channel/whatsapp-done.tsx` — ActionBar "28 of 36 settled" + Done, a `FormDialog` sheet (Q10)
  with the ux copy, Refused state ("Settle them" / "Done anyway"); the page shows "Updating WhatsApp…" while PUSHING
  and the partial line after Done. Copy in `WHATSAPP_SETTLE`.
- Feature registry: the route and `channels.catalogue-replace`.

## Seams for the next units
- **U3 (unreadable):** `SETTLE_STATE.UNREADABLE` via `moveSettle(id, null, UNREADABLE)`; Skip should make the catalogue
  LIVE through the same `catalogueRepository.handOver(id, [])` and a sync.
- **whatsapp-catalogue U4 (card):** settle DONE = Catalogue ticked; counts as in its own handoff.

## Surprises
- `ChannelListing` allows one listing per (connection, product), so a product never has two WhatsApp items.
- Items not settled at "Done anyway" and items gone from the read stay on WhatsApp untracked (Q9). Settling them
  later, after DONE, links them but nothing removes the WhatsApp original: not covered by any unit yet.
- A replace job that exhausts its 8 retries while begin never ran leaves the settle PUSHING (no reopen).
- Listings keyed on Meta's id when the retailer id is blank would be sent under that id: unverified against Meta.

## How to verify
`npx vitest run tests/integration/whatsapp-catalogue-handover.test.ts` (6), the sync and import files, then
`npm run gate`. Full `npm run test:integration` green (152 files).
