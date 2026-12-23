# Handoff — sale-preview U3 (done; CHOOSE in the send path, adding later, Home's server read; server only)

- **Done:** 2026-12-20, lane 2, branch `ai-listing-lane2` (local build mode: committed, never pushed). [CONTRACT] and [MIGRATION].
- **Closes:** D3's send, D4, D7's server read; A8, A12 (server side); Q9 `implemented (unit 3)`. U4 is **not** started.

## What exists
- **Migration `20261231090000_platform_listing_choose_mode`** (TRD said none): the column had a check (`'offer','new'`) that refused `'choose'`. It only widens the check, so the old build is unaffected (ADR-0087); no data dropped.
- `platform-listing.types.ts`: `CREATE_MODE.CHOOSE`, `ChosenMode` (what a person picks), `PAGES_FOUND`, `LISTING_STATUS.CHOOSE_PAGE`, `ListingStartsAttentionDTO` / `ChannelCountDTO`.
- `listingCreateService.startForSale` now makes the draft `CHOOSE` (the flip U2 left). `send` settles a `CHOOSE` row first: `findPages`; none -> guarded `setCreateMode(id, NEW, onlyIf CHOOSE)`, re-read, goes on as `NEW`; found -> `refuse([pages_found], { ticket: false })`. `inputFor` treats anything but `offer` as `new`.
  `startDraft` takes `ChosenMode` only, so a person's choice (`offer` or `new`) replaces `choose` through the existing "Put on Amazon" flow.
- `listingPlan.listingStatus` takes `choosePage` (from `asksForPage(issues)`), giving `CHOOSE_PAGE` for a not-yet-on-marketplace `attention` row. Words/tone added in `platform-listing-copy.ts`.
- `platformListingRepository.setCreateMode`, `startCounts` (one statement per shop). `listingProblemsService.starts` -> `ListingStartsAttentionDTO | null`; `homeDAL` adds `attention.listingStarts` (own read, fails alone).
- `sellPlacesService.add(orgId, productId, channels)`: 409 for a draft or archived product, `keep`, then one `channels.start-listings` job. Routes `POST …/products/[id]/sell-places` (org, `{ feature: CHANNELS }`) and the admin twin (audit entry per marketplace started); `addSellPlacesSchema`; both `sellPlacesApiClient`s gain `add`.
- `gapWarnings` moved to the pure `listing-create.ts` (the service had crossed 25 KB).

## Seams for later units
- U4 reuses `sellPlacesService.keep` and the same job; nothing else is needed from channels.
- U5/U6 (screens): `attention-lines.ts` must read `attention.listingStarts` ("{n} Amazon listing needs a fix", "{n} products: choose their Amazon page", each opening Products "Needs fixing", within the cap of five); the type is in place, the line is **not** (UI). `CHOOSE_PAGE` copy exists in `statusText`; the **Choose** button opens today's create flow.
- `ListingScreenDTO.draft.mode` can now read `choose`; `listing-draft-banner.tsx` shows nothing for it (offer/new only). U5/U6 should word it.

## Surprises
- A refused listing and a page question are told apart by the stored `pages_found` issue, not by a column; a claim clears `issues`, so a re-sent row stops asking.
- The retry caveat from U2 stands: a refused row counts as never sent and is re-sent by a retry.

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5433/bhendi_bazaar_ci npx vitest run tests/unit/sell-places.test.ts tests/unit/sell-places-add-routes.test.ts tests/unit/listing-plan.test.ts tests/integration/start-listings.test.ts`
