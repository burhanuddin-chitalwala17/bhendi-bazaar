# Handoff — sale-preview U2 (done; Put on sale with channels and the start-listings job, server only)

- **Done:** 2026-12-20, lane 2, branch `ai-listing-lane2` (local build mode: committed, never pushed). [CONTRACT], no migration.
- **Closes:** D2, D3's job; A5, A6 (server side), H1, H2, H4-H6. Decision Q14 `implemented (unit 2)`. U3 is **not** started.

## What exists
- `src/lib/validation/schemas/put-on-sale.schema.ts` (new): `putOnSaleSchema` and `teamPutOnSaleSchema` moved here from `product-draft.schema.ts`, gaining `channels` (`z.enum(MARKETPLACE_CHANNELS)[]`, default `[]`).
  An autosave still refuses `channels`.
- Routes (org and admin): `channels` non-empty -> `sellPlacesService.keep` first, then `putOnSale(..., { startListings: kept })`; a successful sale answers `channels: { kept, dropped }`.
  The admin twin keeps for `productTeamService.shopOf(id)`. Catalog never imports channels.
- Catalog: `PutOnSaleInput.startListings`, `PutOnSaleResult` (onSale) gains optional `channels` (`PutOnSaleChannelsDTO`); `product.repository.putOnSale` enqueues
  `channels.start-listings` in the sale's own transaction, after the guarded `updateMany` (so a lost race or a later throw takes the job with it).
- `server/shared/jobs/start-listings.job.ts` (spec: `{orgId, productId, channels[]}`, grouped by shop, retry 5 x 30 s), handler in `channels.jobs.ts` behind `lockedSkip`; in `JOB_FEATURES` as `{ ...CH, how: SKIPS }`.
- `server/channels/start-listings.service.ts`: per channel, `listingCreateService.startForSale` then `listingPublishService.publishProducts`. A `DomainError` is that channel's outcome; any other fault is rethrown after every channel ran (queue retry; redelivery is safe).
- `listingCreateService.startForSale` (`StartForSaleResult`, `ON_MARKETPLACE` in `platform-listing.types.ts`): rechecks the hard reasons through `hardReasonOf`, refuses a product a mirror already holds, leaves a sent/sending/checking row, reuses a never-sent row, else `createDraft`.

## Seams for U3
- `startForSale` makes the draft `CREATE_MODE.NEW`, **not** `CHOOSE`: the column accepts it, but nothing in the send path settles `CHOOSE` yet, so it would have mis-sent. U3 adds `CHOOSE` to `CREATE_MODE`, `setCreateMode`, the `send` branch and `pages_found`, then flips the one line in `startForSale` (the file's comment says so).
- U3's add-later route reuses `startListingsService.run` (or `startForSale` + `publishProducts`) with `keep`.
- U4 passes each product's kept list to `putOnSale` as `startListings`; nothing else in catalog changes.

## Surprises
- `product.repository.ts` is pinned at 45 KB and sat at 45.7; two comment lines were trimmed so the enqueue fits (now under the ceiling). `product-lookup.repository.ts` untouched.
- `startForSale` makes the same hard-reason check as `keep` but does not need `sellBases`: it reads the product through `forListing` (a draft would be skipped, but the job runs after the sale).
- The mutation runner needs the suite green first; the integration file leaves no rows (the extra shop and its address are deleted).

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/unit/put-on-sale-schema.test.ts tests/unit/put-on-sale-routes.test.ts tests/integration/start-listings.test.ts tests/integration/product-drafts-commands.test.ts`
- A refused (attention, never-sent) listing counts as never sent, so a retry caused by another channel's fault re-sends it (up to the 5 retries); accepted, matches the TRD's "used as it is".
