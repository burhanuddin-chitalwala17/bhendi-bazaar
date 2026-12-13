# whatsapp-catalogue unit 3 — triggers and the nightly pass

- **Status:** done
- **Commit:** `whatsapp-catalogue unit 3: triggers, nightly pass …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q18, Q19 added (implemented); Q4 implemented. Q8 stays decided (the card is U4). TRD D3, D5 now cite Q18, Q19.

## What changed
- `server/shared/jobs/catalogue-dirty.job.ts` [CONTRACT, shared job]: `social.catalogue-dirty({ orgId | null })`; `catalogueDirty(db, orgIds)` (one per shop per 240 s slot, run when the slot closes — Q18) and `catalogueDirtyAt(db, orgId, at)` (an offer's or auction's start and end).
- Marked by: `productsService` create/update/archive/restore and `createForListingIn` (in its tx), `productService.setImages`, bulk import, bulk price and archive (`product-bulk.service`), promotions' create/update/deactivate (+ start, end; platform offer = null = every shop), bidding create (now, start, end, in its tx) and cancel, and the stock-changed job (`whatsappCatalogue.stockMoved`, via new `productService.orgsOf`).
- `catalogue-sync.service.ts`: `dirty(orgId)` queues a sync per live catalogue (`catalogueRepository.liveIn`); `full(connectionId)` = sync of kind `FULL`: every item resent whatever its hash, and every retailer id on Meta not sent this pass deleted (untracked: no `CatalogueItem` row; the batch's `itemCount` counts them); busy throws for a queue retry; a second job for the same night finds a FULL batch done in 12 h and does nothing. `scheduleFull()` from `maintain`: each live catalogue at `untilNightSlot` (01:00–05:00 IST by a hash of the connection id), slot keyed by the night.
- `providers/meta/whatsapp-catalogue.ts`: `retailerIds` (paged `/products?fields=retailer_id`).
- Registry: `channels.catalogue-full` (Social selling), `social.catalogue-dirty` (core, with reason).

## Seams for U4 (card)
- Counts by state from `CatalogueItem`; "updated" = last `CatalogueBatch.finishedAt` (FULL batches count too).
- Sync now: `whatsappCatalogue.requestSync(orgId, connectionId, 0)` (one per minute per number) or `dirty(orgId)`.

## Surprises
- pg-boss slots a singleton by **send** time and a finished job keeps its slot (`job_i4`): D3's `afterSeconds 0, onePerSeconds 600` would have swallowed later changes in the window (Q18).
- `pgboss.job.start_after` read through Prisma raw comes back shifted by the DB's time zone; tests read `extract(epoch …)`.
- A FULL batch Meta fails (`abandon`) still counts as tonight's pass for the 12 h guard; its items stay Pending for the next sync, foreign deletes wait a night.
- `audience-checkout-opt-in.test.ts` failed once in a full run and passed alone and in the earlier full run: flaky, unrelated.

## How to verify
`npx vitest run tests/integration/whatsapp-catalogue-sync.test.ts` (24) and `tests/unit/whatsapp-catalogue-night.test.ts` (2), then `npm run gate`.
