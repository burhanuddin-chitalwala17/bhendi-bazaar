# whatsapp-catalogue-import unit 1 — reader and the Listings page with WhatsApp as source

- **Status:** done
- **Commit:** `whatsapp-catalogue-import unit 1: …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q6–Q8 added; Q1 implemented (SKU auto-link, unchanged `listing-match.ts`).

## What changed
- `providers/meta/catalogue-read.ts`: the WABA's first `product_catalogs` entry, its `/products` paged by
  Meta's cursor (100 a page), each item a `ReadListing` keyed on retailer id (Meta's id when blank);
  `retailer_product_group_id` → `parentSku` (a group of one is none); price "₹1,299.00"/"1299 INR" → paise,
  anything else null. `listingDetail` reads one item's name, description and photos. Meta's errors become
  the marketplace read errors (190 → auth, permission → request error, else unavailable).
- `providers/listing-source.ts` + `sourceFor(channel)` in `providers/index.ts`: what Listings and Settle need
  of a source; marketplaces and WhatsApp both implement it.
- `channel-connection.types.ts`: `LISTING_SOURCES`, `ListingSource`, `isListingSource`, `LISTING_SOURCE_LABELS`,
  `SETTLE_STATE`. The Listings page and Settle side DTOs now carry `ListingSource`.
- `channel-import.service.ts`: `runRead`, `requestRead`, `listingsPage`, `leaveOff`, `bringBack` accept
  WhatsApp; the plan is the source's (Q7: `planOf`, `assertListingPlan`, `mayActOnListings`, `mayRead`).
  A WhatsApp read's 190 goes through `connectionHealth.lost`; a finished read marks `settleState` OPEN
  (items) or DONE (none), only from null (Q6). No locations, facts fill or platform listings for WhatsApp.
- `channel-settle.service.ts`: the live read and labels go through `sourceFor`; settle and retry photos
  assert the source's plan. `channels.jobs.ts`: read and photo-copy jobs check the source's plan.
- `whatsapp-setup.service.ts`: the Connected hand-over also queues `channels.read-listings` (Q8).
- Migration `20261204030000_whatsapp_catalogue_settle`: `settleState` on `ChannelConnection`.
- Listings page: WhatsApp title, intro, first-read line, read-failed line, the grouped-items hint
  (`WHATSAPP_SETTLE` in `settle-copy.ts`); stock sync and publish bar skipped for WhatsApp. Lock buttons
  use `featureForSource` (`src/components/channel/source-feature.ts`).
- Five routes (read, leave-off, bring-back, photos/retry, settle) dropped the route-level Channels lock;
  `feature-registry.ts` classifies them `SOURCE` (the service asserts the source's plan).

## Seams for the next units
- **U2 (Done):** claim `settleState` OPEN → PUSHING with a conditional update on the connection repository;
  the left-off rows are `leftOffAt` on the WhatsApp connection's `ChannelListing`s, the linked ones
  `productId`. Make whatsapp-catalogue's `channels.catalogue-begin` handler wait while `settleState` is OPEN.
  The ActionBar count, Done sheet, stale banner and filter chips from ux.md are U2's.
- **U3 (unreadable):** a permission refusal today stops the read as `NOT_ALLOWED`; map that to
  `SETTLE_STATE.UNREADABLE` and the card step.

## Surprises
- `channel-connection.repository.ts` went over 25 KB: `forOrders` (read-only) moved to the passes repository.
- `listing-photos.ts` now also allows Meta's photo hosts (`*.xx.fbcdn.net`, `lookaside.fbsbx.com`), so Add as new
  can copy a WhatsApp item's photos; unverified against live Meta answers.
- Unlink, Link back and "Not one item" stay locked by Channels on both sides (Q7).
- Every integration test that mocks `@server/channels/providers` now also mocks `sourceFor`.
- The full `npm run test:integration` ran once: 145 of 146 files green; `feature-enforcement` caught `requestRead`
  looking up the row before the plan. Fixed (plan first) and that file re-run green, not the whole suite.

## How to verify
`npx vitest run tests/unit/whatsapp-catalogue-read.test.ts tests/integration/whatsapp-catalogue-import.test.ts`
(11 tests), then `npm run gate`.
