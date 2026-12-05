# bulk-publish unit 1 — read model and fix groups

- **Status:** done
- **Commit:** `bulk-publish unit 1: read model and fix groups` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q4 (left out = archived; every product counted; "there" = mirror link or a sent `PlatformListing`), Q5 (photo/text checks) added, implemented. Q1–Q3 stay decided (units 2–3).

## What changed
- `server/channels/bulk-publish.service.ts`: `bulkPublishService.overview(orgId, source)` for `amazon`, `flipkart`, `whatsapp` (`ListingSource`) → `BulkOverviewDTO` (counts there/ready/needsFix/leftOut, fix groups largest first, `connected`). Null when never connected or Disconnected. A read; asserts no plan (screen reads stay free).
- `bulk-plan.ts` (pure): `planBulk` (archived → left out, then there, then fix, else ready; a product sits in every group it needs), `photoAndTextProblems` (main image = first real photo in `position` order), `catalogueSubject` (WhatsApp: no row/Pending upsert = ready, Pending delete with a reason = that fix).
- `bulk-publish.types.ts`: `BULK_FIX` closed set; group `key` is `fix` or `fix:fact` / `fix:label`.
- `channel-listing.read.repository.ts`: `ChannelListing`/`PlatformListing` reads split out of the pinned writer (file-size's named split).
- `server/content/channel-fit.service.ts`: `channelFitService.tooSmall` over `channel-rules` (content's public surface).
- Catalog: `productService.forBulk` → `productCatalogueRepository.forBulk` (all products, archived included; census entry).
- Small reads: `catalogueRepository.states`. Census/cohesion entries recorded.

## Seams for the next units
- **U2:** review groups ("New listings", "Changes", "Left out") start from `overview`: ready → CREATE, there → UPDATE candidates. `BulkRun`/`BulkRunItem` migration not made yet. `productIdsSentOn` already treats an in-flight publish as there (R6).
- **U3:** fix-group links: `missing_fact` with a choice fact → `ROUTES.org.fixProducts` (`?channel=&fact=`, the page takes no ids yet); photo/description groups → product edit; `no_category`, `unmapped_value`, `missing_field`, `refused` are not the shop's to fix (word them so). Words go in `channel-copy.ts`. The existing `/channels/[channel]/publish` route is marketplace-publish's review page: U3 must share or move it.

## Surprises
- Readiness judges facts only; photo/description checks come from content's rule and catalog's media, so the service reaches three domains (`file-cohesion` RECORDED).
- WhatsApp's sync never stores a `not_live` row (archived items are deleted, then forgotten), so WhatsApp counts are taken against the shop's products, not the catalogue rows.
- First full integration run had two unrelated failures (`audience-checkout-opt-in`, `seal`); both pass alone, and the rerun was fully green.

## How to verify
`npx vitest run tests/unit/bulk-plan.test.ts tests/integration/bulk-publish-read.test.ts` (9), `npm run gate`, `npm run test:integration` (152 files green).
