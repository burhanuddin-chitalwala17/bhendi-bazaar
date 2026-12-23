# Handoff — video-input U4 (the phone: link, sheet, shrink, resumable upload, line, Drafts row)

- **Written:** 2026-12-23, lane 2 build session on `ai-listing-lane2`. Local build mode: committed, never pushed. UI only; no migration, no contract change.
- **State:** done, reviewed in a fresh context, findings fixed. U5 (what we found, Write it for me from the read, adoption, admin form, privacy sentence) not started. Q7, Q8, Q10, Q12 `implemented (unit 4)`. Closes A1-A3, A9 on screen.
- **Lane note:** expect conflicts in `package.json`/lockfile (one package), `docs/DEPENDENCIES.md` (row + `Verified`), `docs/ARCHITECTURE.md` test-file counts (now 540 / 412), `tests/unit/chat-store.test.ts`, `src/lib/offline/offline-db.ts` (version 5).

## What shipped
- `components/listing/video/`: `video-copy.ts` (ux.md copy deck, exact), `video-checks.ts` (type, 200 MB, length rounded up, data estimate, minutes left), `useVideoPick` (first of several, checks before anything is sent), `useVideoShrink` (mediabunny by dynamic `import()`, H.264 720p ~2 Mbit/s; any failure or a result no smaller sends the file as picked), `video-uploader.ts` (`sendParts`: in order, resumes from what the store holds, restart from part 1, three tries per part, a cut connection waits and uses no try), `useVideoUpload` (create counts and reserves BEFORE any data, parts, `uploaded`, Cancel, Try again, pick-up of a stored file on open), `useVideoWatch` (polls `?latest`, slow past 15 min), `useVideoAdd` (composition and D1's refusals), `VideoLink` / `VideoSheet` / `VideoLineView`.
- `videoApiClient.putPart` (the one raw `fetch`, named in `api-clients.test.ts`).
- Device: `offline-db.ts` v5 adds `videoUploads` (all earlier tables kept); `video-store.ts` (per user and product, 7 days, swept per call); `clearOfflineStores` also empties it at sign-out.
- Surfaces: chat `PhotoSheet` (`video`, `counts` props, `ChatCards` builds `useVideoAdd`, polling only while the sheet is open); form `PhotosVideo.tsx` mounted in `photosExtra` beside `PhotoTiles` (index.tsx +1 element, no U5 file touched); Drafts row line in `ProductsTable`.
- Package: `mediabunny` 1.66.5 exact (published 2026-11-26), MPL-2.0, ~760 KB min / ~190 KB gzip, loaded only by `useVideoShrink`; lockfile diff is that package plus its two type-only deps.

## Seams for U5
- `useVideoAdd` exposes `watched` only through the line; U5's D5 reads `videoApiClient.latest` itself (`useVideoRead`). The READY line currently has no action: U5 turns it into D5 in place.
- `VideoUseDTO.version` must be adopted before the next autosave; refusals under `details[0].message` (`ALREADY_USED`, `NOT_READ`, `EXPIRED`); `showToBuyers` on sale answers `409 NOT_READ` until the shown copy exists.
- The hint "For buyers to watch..." beside today's Add video (D1 Phone/desktop row) is NOT added: it lives in `ProductMediaManager`'s YouTube field (shared, not in U4's file list).
- Cancel racing the upload start can orphan one multipart upload (bounded by the bucket's one-day abort).

## Review (fresh context) and what is left open
- Fixed: `AbortSignal.any` unguarded (now `withTimeout`, test with it removed), Cancel racing the create now cancels the read, endless restart loop capped, a 409/410/422 on a part link ends the upload, abort listener removed in a `finally`, a guard that `mediabunny` is only dynamically imported.
- Open (should-fix, for the owner): a Cancel while offline can leave one WAITING_UPLOAD read until it expires; a resumed upload refused at the parts step shows no line; the camera-blocked copy and `buyersHint` (D1/D2 rows) are not wired; the line announces each percent, not each 25%, and shows an icon, not a thumbnail.

## Only a phone can confirm
Real encode by mediabunny (iPhone Safari 16.4+, Android Chrome), `capture="environment"` opening the camera app, large-file Blob slicing and IndexedDB storage of ~100 MB, a real signed PUT per part, background/sleep resume, and the sheet at 390px. Phone width was not viewed (no `.env.local` or sign-in in this worktree).

## Verify
`npx vitest run tests/unit/video-link.test.tsx tests/unit/video-phone.test.ts tests/unit/chat-store.test.ts tests/unit/drafts-shelf.test.tsx tests/unit/api-clients.test.ts`
