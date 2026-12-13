# whatsapp-catalogue unit 2 — create/attach, sync and batches

- **Status:** done
- **Commit:** `whatsapp-catalogue unit 2: begin, sync and batches …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q16, Q17 added (implemented); Q5 implemented. Q4, Q8, Q10 stay decided (triggers, nightly pass, card are U3/U4).

## What changed
- Migration `20261204090000_whatsapp_catalogue`: `WhatsAppCatalogue` (per connection: catalogue id, phone id, `SETTLING|LIVE`; Q16 — not a column on the connection, whose writer is at 25 KB), `CatalogueItem` (D2, with `op`/`batchId` while Pending; partial indexes by state for the card), `CatalogueBatch`.
- `whatsapp-catalogue/catalogue.repository.ts`: the one writer of all three. `keep` clears items and open batches when the number or catalogue changes; `openBatch` is one `unnest` upsert (3,000 rows); `finish` is set-based.
- `providers/meta/whatsapp-catalogue.ts`: attached catalogues, item count, `ensureOurs` (found by name `Bhendi Bazaar · WhatsApp`, else made in the owning business), attach, commerce on (catalogue + cart), `items_batch`, batch status (`running|finished|failed`).
- `whatsapp-catalogue/catalogue-sync.service.ts`:
  - `begin` (handler of `channels.catalogue-begin`): under the `catalogue` lane; an attached catalogue with items → `SETTLING`, nothing sent; else live, switched on, sync queued.
  - `sync` (`channels.catalogue-sync`, `catalogue-sync.job.ts`): the lane lease renewed per page and batch; open batches polled first; live products read in pages of 500 (`productService.liveForCatalogue`, new `product-catalogue.read.repository.ts`), priced by `resolveProductPrice`, stock = active locations minus `lockedAmong`; photos through `marketplacePhotoUrls` (JPEG/PNG); only hash-changed or non-Sent items go; left-out items once Sent are deleted; products no longer live deleted then forgotten. Busy → one more sync a minute later.
  - `settled(orgId, connectionId)`: the seam for whatsapp-catalogue-import's Done (import D4): `SETTLING → LIVE` and a sync.
  - `askMissing`: the daily `maintain` asks begin again for a connected number with no catalogue (connect-whatsapp Q31 backfill).
- `feature-registry.ts`: `channels.catalogue-sync` under Social selling.

## Seams for the next units
- **U3 (triggers, nightly):** enqueue through `whatsappCatalogue.requestSync(orgId, connectionId, afterSeconds)` or the shared `social.catalogue-dirty` spec you add; the nightly pass is batch kind `FULL` (pass it to the inner `sync`, currently fixed to `SYNC`). Foreign-item deletion is not here.
- **U4 (card):** counts from `CatalogueItem` by state (`SENT`, `LEFT_OUT` + `reasonCode`, `REFUSED` + `metaReason`); "updated" = last `CatalogueBatch.finishedAt`; first-use progress from batch counts.
- **whatsapp-catalogue-import U2:** call `whatsappCatalogue.settled` after Done; a `REPLACE` batch kind exists.

## Surprises
- `product.read.repository.ts` is pinned at its size, so the live read has its own file (census entry added).
- The service reaches bidding, catalog and promotions: recorded in `file-cohesion.test.ts`.
- Meta batch statuses beyond `finished`/`in_progress` are assumed (`RUNNING` set in the provider); unverified against a live account. An error without `id` is unmatched (Q17).

## How to verify
`npx vitest run tests/integration/whatsapp-catalogue-sync.test.ts` (14), then `npm run gate`. Full `npm run test:integration` was green (148 files).
