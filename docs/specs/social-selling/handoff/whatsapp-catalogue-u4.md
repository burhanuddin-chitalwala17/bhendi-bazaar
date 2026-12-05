# whatsapp-catalogue unit 4 — card line, details, Sync now

- **Status:** done
- **Commit:** `whatsapp-catalogue unit 4: card line, details …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q20 added (implemented); Q8, Q10 implemented. TRD D7 cites Q20. Every TRD Delivery unit is now built.

## What changed
- Migration `20261204235000_whatsapp_catalogue_synced_at`: `WhatsAppCatalogue.syncedAt`, set by `catalogueRepository.synced` when any sync kind ends `synced` — a sync with nothing to send makes no batch, so "updated" would never move without it.
- `whatsapp-catalogue/catalogue-line.ts` (pure): ux.md's state from counts — `first_use`, `empty`, `success` (Partial = success with `leftOut`/`refused`), `retryable` (latest batch DONE with its items still Pending), `stale` (Pending, no update in 1 h), `stopped` (not connected).
- `catalogue-view.service.ts` (public): `line`, `details` (left out per shown reason and refused with Meta's reason, 100 rows each, named via `productService.forMessage` so only the shop's own), `syncNow` (→ `{ result, queuedAt }` server clock). `catalogue-view.types.ts` [CONTRACT].
- `catalogue.repository.ts`: `summary`, `detailRows`, `synced`.
- Card: `WhatsAppCardFacts`/`WhatsAppCardDTO` gain `catalogue`; the DAL reads it (a failure costs the line only); the checklist's catalogue step ticks once not first use, or when import's settle is DONE (both kept on rebase).
- Routes: `GET …/channels/whatsapp/catalogue` (free; `?part=line` for polls), `POST …/whatsapp/catalogue/sync` (Social selling). Registry classified.
- UI: `whatsapp-catalogue-line.tsx`, `whatsapp-catalogue-details.tsx` (HandoffSheet, side panel from `lg:`), hooks `useCatalogueLine` (polls in first use), `useCatalogueSyncNow` (Syncing… → Still syncing… at 3 s → Updated just now.), `useCatalogueDetails`; copy `CATALOGUE` in `channel-copy.ts`; the disconnect dialog says the catalogue stays and where to delete it (Q10).

## Seams
- bulk-publish U3: Fix links to `ROUTES.org.channelPublish(orgId, "whatsapp")` unfiltered; that page groups by reason (Q20).

## Surprises
- Review blocker fixed: waiting for a new batch after Sync now never ended on an in-step catalogue (hence `syncedAt`), and the phone's clock was compared with the server's (hence `queuedAt`).
- ux.md "Partial" shows as the Success line plus "6 left out · Fix" on its own line, as journey 2 words it.

## How to verify
`npx vitest run tests/unit/whatsapp-catalogue-line.test.ts tests/unit/whatsapp-catalogue-card.test.tsx tests/integration/whatsapp-catalogue-card.test.ts` (9 + 5 + 6), then `npm run gate`. Full `npm run test:integration` green (162 files).
