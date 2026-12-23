# Handoff — bulk-photo-drop U1 (done; the batch exists through the API)

- **Written:** 2026-12-19, by the lane 3 build session
- **Branch:** `ai-listing-lane3` (parallel lane, from `ai-listing-build` at 169f6c11; local build mode: committed, never pushed)
- **TRD:** [D1, D6, D10, D12 in part](../docs/specs/ai-listing/bulk-photo-drop/trd.md), Delivery item 1 [MIGRATION] [CONTRACT]. U2 is **not** started.
- U1 needed nothing of assist U4–U7: it builds on the drafts (`saleMinimum`, the draft columns) and calls no model.

## What U1 did
- **Tables** (migration `20261221090000_listing_batch`, additive): `ListingBatch`, `ListingBatchPhoto`, `ListingBatchGroup`,
  `ListingBatchAnswer`, four enums, and the partial unique index `ListingBatch_one_open_per_org` (migration-only, like
  `BiddingEvent_one_open_per_product`). Groups and answers have no writer yet. `ListingBatchGroup.colours` is the TRD's per-photo
  colour map; `ListingBatchAnswer` is `kind, factKey, answer, products (JSON), undoneAt` — shaped by U4, which may add columns.
- **Listing, `server/listing/bulk/`:** `batch.repository.ts` (the one writer; `lock` is `FOR UPDATE` scoped by org; `move` only from the
  state read; `create` returns the race winner on a unique violation; every write bumps `version`), `batch.service.ts` (`start`,
  `current`, `line`, `batchOf`, `registerPhotos`, `reportPhoto`, `close`), `batch.types.ts` (`BATCH_STATE`, `canMove`, DTOs,
  `BATCH_MESSAGE`), `batch-queue.ts` (pure `rowState`, `summarise`, `reportsFinished`, `toFinish`: the one source of the rows, counts
  and the finished rule).
- **Catalog:** `productService.batchSummaries(orgId, ids)` (reads `batchRows` in `product-lookup.repository.ts`, census +1 "sees drafts
  on purpose"); `missing` is `saleMinimum`'s own list. Type in `product-batch.types.ts`.
- **Routes:** `POST /`, `GET current`, `POST [id]/photos`, `PATCH [id]/photos/[clientKey]`, `POST [id]/close`; all `{ core: FREE }`.
  Caller: `src/components/listing/bulk/batchApiClient.ts` (U5's hooks use it). Schema: `listing-batch.schema.ts` (strict).
- **Docs:** `docs/contracts/listing.md` "The batch"; decision Q1 `implemented (unit 1)`; Verified dates; ARCHITECTURE counts.

## Seams for the next units
- **U2:** `batchRepository.move(orgId, id, from, to)` is the state change (SORTING claim, GROUPED write); add the group writes and
  `sortRequestedAt/sortStartedAt/sortAttempts` commands to the same repository, each bumping `version`. `UPLOADING → GROUPED` is
  allowed for sort-myself. The sort and groups routes join `feature-registry.ts` (`sort` is `AI_LISTING`, the rest `FREE`).
- **U3:** the make job closes a batch with `closeRequestedAt` set: `MAKING → QUEUE` then `close` (the machine refuses `MAKING → CLOSED`
  on purpose, so a close request cannot skip the groups still to make).
- **U4:** `batchService.batchOf` is ready for the data-access layer's Drafts marker; `reportsFinished` is what Put on sale uses to set `FINISHED`.
- `current` costs 1 statement when unchanged; the budget test holds 1, and 8 for a 20-row read.

## Surprises
- `since` equal to the version is one statement, but a **missing** open batch also costs one (`openHead`), then `{ batch: null }`.
- A product removed from the shop reads as `removed` (absent from `batchSummaries`), and is not counted in `summary.products`.
- Disposable DB for lane 3: `postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci`.

## Verify
- `npx tsc --noEmit -p .`; unit suite; `DATABASE_URL=… npx vitest run tests/integration/listing-batch.test.ts tests/integration/db-ops-budget.test.ts`.
- Mutations (all red) are in the commit body.
