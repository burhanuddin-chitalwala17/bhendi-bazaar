# Handoff — sale-preview U4 (done; bulk complete, chat's server half; server only)

- **Done:** 2026-12-20, lane 2, branch `ai-listing-lane2` (local build mode: committed, never pushed). [CONTRACT], no migration.
- **Closes:** D5 in full (A9 server side). D6's **server** half in full (the send and the refusal map). Decisions Q15 and Q16 stay `decided`: each also restores signed-off **words** on a screen (U6), so neither is shipped yet. U5 is **not** started.

## What exists
- Bulk `POST …/listing-batches/[id]/put-on-sale` gains `channels` (`batchPutOnSaleSchema`, default none). The route calls `sellPlacesService.keepReady` for the whole selection, builds a `Map<productId, {kept, dropped}>` and hands it to `saleService.putOnSale(…, kept)`, which passes each product's `kept` to catalog's `putOnSale` as `startListings`. Listing never imports channels. An onSale outcome carries `channels: {kept, dropped}`; if the marketplace read throws, the sale goes ahead with none started and the answer has `channelsFailed: true` (hld D2).
- **Bulk keeps only READY** (spec: "the chosen channels that are READY for it"): a product that merely needs facts is *not* started (reported `needs`); this differs from the single-product `keep`, which keeps `needs`. `unread` is not started either.
- `GET …/put-on-sale/preview?ids=` (`saleService.assertSelection` checks the ids are this open batch's, then `sellPlacesService.bulkPreview`): `BulkPlacesDTO` `{ products, marketplaces: [{ channel, label, ready, needs, unavailable, locked }] }`. `locked` when the plan holds every product back (B7 says "needs the Channels plan"). Registry `{ core: FREE }`. `batchApiClient.putOnSale(…, channels)` and `.salePreview`.
- Chat: `chatSetSchema`/`teamChatSetSchema` take `sendTo` (an answers set only). Both set routes save first, then `sellPlacesService.sendAfterSave` (`add` for the one marketplace) and add `{ sent, sendFailed }` to the saved answer (a draft: `sent` null; unusual price: no send). Admin twin records one `PRODUCT_SENT_TO_MARKETPLACE` per marketplace started.
- `GET …/products/[id]/sell-places/refusal?channel=` (org, `CHANNELS`; admin twin) -> `{ refusal: ListingRefusalDTO | null }`: `platformListingService.complaint` issues mapped to facts through the channel map (`listing-refusal.ts`, pure); no attribute, a brand/MRP/barcode need or a field -> `fact: null` (open the listing screen). Both `sellPlacesApiClient`s gain `refusal`.

## Left for the UI units (U5/U6) and chat U5/U6
- B7 sheet (`SelectionSaleSheet`): read `salePreview`, send `channels`, show counts, "needs the Channels plan", the restored words (ux.md "Changes after sign-off" retired in U6). Nothing in `server/` or `src/lib` carried the interim words.
- C8 card: pass `sendTo` with a set on a product on sale; show "Saved. Sending to {marketplace}", the `sendFailed` line, and (terminal) call `refusal` and open the card on `issues[].fact`, else the listing screen. "When fixed, it is sent again" = the next `sendTo` set; no new server code.
- No chat U5/U6 code was touched or needed, so no "U4b" is outstanding on the server.

## Surprises
- A refusal issue is told apart from the page question by `complaint`'s own filter (`pages_found` hidden).
- `refusal` throws 404 `Listing` when the product has no listing there yet; the card should call it only after a send.

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/unit/bulk-sale-places.test.ts tests/unit/chat-send-refusal.test.ts tests/integration/sell-places.test.ts`
