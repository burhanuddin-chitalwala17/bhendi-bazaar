# Handoff — bulk-photo-drop U5 (done; B1-B3 on screen: pick, upload, sort, check the groups)

- **Written:** 2026-12-20, by the lane 3 build session (resumed after a 402 death; nothing of the first attempt was left to keep)
- **Branch:** `ai-listing-lane3` (parallel lane; local build mode: committed, never pushed). Two `wip:` commits (61db5e40, 7c972095) precede the unit commit.
- **TRD:** D2, D4, D13 (Delivery item 5). Closes A2-A4 on screen. Decisions Q11, Q12, Q19 `implemented (unit 5)`. No migration, no new contract shape beyond `BatchPhotoDTO.ref`.
- **Expect conflicts in** `docs/ARCHITECTURE.md` counts, `src/components/CLAUDE.md` Verified (and one new bullet), `server/shared/routes.ts`, `org-pages-copy.ts`.

## What U5 did
- **Server (small):** `BatchPhotoDTO.ref` (the stored URL) on the full read while the batch is UPLOADING, SORTING or GROUPED, through `mediaBulkService.imageRefs` (one statement); none once drafts exist. `listOrgsForUser` also returns the org `code` (an upload's path must start with it).
- **Offline:** `lib/offline/offline-db.ts` is the one open and upgrade (DB version 2: `queue`, `batchPhotos`, `batchDevice`); `draft-store.ts` now opens through it. `lib/offline/batch-store.ts` keeps each shrunk photo by batch and `clientKey` until the server confirms it, and remembers which batches this phone began (to tell "only on the phone it was picked on" from another device's upload).
- **Shrink:** `lib/image/shrink.ts` (JPEG, 1,600 px long edge, 0.8; `OffscreenCanvas` else `<canvas>`).
- **Upload:** `batch-uploader.ts` is the pure queue (one at a time, 3 retries with 1/3/9 s waits, offline waits instead of spending tries, bytes never sent twice if only the report failed). `useBatchUpload` + `BatchUploadProvider` (mounted in the org layout, inside `ShopPlanProvider`) hold it across pages and resume from IndexedDB on open.
- **Screens (`components/listing/bulk/`):** `BatchScreen` switches stage; `PickPhotos` (B1), `Sorting` (B2), `CheckGroups` (B3), `PhotoTile`; hooks `useBatch` (5 s check, `since`), `usePickedPhotos`, `useSortFlow`, `useGroupEdits` (pure rules in `group-edits.ts`, one PUT in flight, version adopted, 409 says reload); words in `bulk-copy.ts` and `bulk-words.ts`. Page `products/photos/page.tsx` + `loading.tsx`; `batch.dal.ts`.
- **Header words (Q11):** Products header "Add a product" / "Add many products" (-> `ROUTES.org.bulkPhotos`), a link "Upload a spreadsheet" under it; the spreadsheet page and the admin shop's button say "Upload a spreadsheet".

## Seams for U6
- `BatchScreen`'s `Made` card is a placeholder for MAKING/QUEUE (link to Drafts). U6 replaces it with the queue (`Queue.tsx`) on the same route; `useBatch` already polls and returns the full DTO (rows, cards, `lastApply`).
- `useBatchUploads()` is null outside the org layout; `BatchScreen` renders nothing then.
- ProductsView.tsx and console-copy.ts needed no change: the header lives in `products/page.tsx` + `products-copy.ts`.

## Deviations / gaps
- B1 "Take photos" is a second file input with `capture`; "Choose again" opens the picker but a re-picked photo is a new photo of the batch (no re-key to the lost one).
- The ux.md "Sorting and writing are paused: {reason}" on B1 shows the generic "they aren't available right now" only when AI listing is off; a spend-limit pause is known only after a sort (B3 shows it with the real reason).
- No real-device check of the canvas path (jsdom/happy-dom stub only).
- Phone width: NOT viewed in a browser (no `.env.local`/auth in this worktree).

- Review leftovers (not fixed; for U6 or the owner): B3 has no `lg` drag (copy says "Drag a photo"; move is by select + Move to); B3 Empty "Choose photos" closes the batch without the B8 "Close this batch?" confirm; removing every photo is not saved (empty list is not sent); "Try again" copy on a failed Sort-myself has no button; unused copy keys (tile.photo/remove/showAll, groups.group, tryAgain, pick.tryAgain, sorting.tryStart); an org with no `code` makes uploads fail generically; `BatchPhotoDTO.ref` not yet in docs/contracts/listing.md.
- Full unit suite: 842 pass, 49 fail (42 Notice table, rest unrelated env: pgboss drift, courier/parcel/refund integration).

## Verify
`npx tsc --noEmit -p .`; `npx vitest run tests/unit/bulk-photos-pure.test.ts tests/unit/bulk-photos-screen.test.tsx`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/integration/listing-batch.test.ts`. Mutations are in the commit body.
