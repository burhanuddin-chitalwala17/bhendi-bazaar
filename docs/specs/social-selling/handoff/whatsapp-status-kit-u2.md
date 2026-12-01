# whatsapp-status-kit unit 2: handoff page and QR

- **Status:** done
- **Commit:** `whatsapp-status-kit unit 2: Status handoff page, Share, QR [CONTRACT]`
- **Verified:** 2026-12-01

## What landed
- `/org/[orgId]/posts/[postId]/status` (`page.tsx`, `loading.tsx`): the page the `post-due` email opens. It is a full page at every width. From `lg:` it is two columns with the QR first (Q14). A Status not due yet shows "This Status isn't ready yet" (a row added to ux.md, Q16); a failed or cancelled one is not found.
- `server/social/status-handoff.service.ts` `page()`: returns `StatusHandoffDTO` (status, caption, files, `readyPostIds`). Files are listed only while the Status is READY. A picture's file is its `whatsappStatus` rendition, made again if missing; a video goes as stored (Q15). `post-destination.repository.ts` `readyStatusQueue` lists the shop's READY Statuses, earliest due first.
- `src/components/social/status-handoff.tsx`, `useStatusHandoff.ts`, `social-copy.ts`, `status-handoff-skeleton.tsx`. The page builds every ux.md state with its copy:
  - Share copies the caption first, then calls `navigator.share` inside the tap. The files are fetched as the page opens, through the library's presigned download links. A refused share or files that didn't load fall back to Download; the QR shows only where the device can't share files.
  - "I've posted it" and Mark as skipped (⋯, only once missed).
  - The "1 of n" stepper with Next.
- `server/shared/qr.ts`: the QR encoder (byte mode, level M, versions 1–10, no package, D3). `src/components/shared/qr-code.tsx` draws its SVG on the server.
- `portal-nav.ts`: an entry's `alsoActiveOn` now also claims a section that has no item of its own yet. Channels claims `posts` (Q14).

## Seams for post-composer U4 (Posts page)
- **Journey 5:** a Ready Status row's badge-button links to `ROUTES.org.postStatus(orgId, postId)`.
- **`HandoffSheet` over a post on a computer:** render `<StatusHandoff>` inside it with `statusHandoffService.page(...)`.
- **Posts menu item:** U4 adds it after Channels (ux-patterns Q110), then removes `alsoActiveOn: ["posts"]` from Channels and points the page's `help` at it.

## For the owner
- Q16: ux.md gained a "Not due yet" row and some lines the copy deck lacked. Re-sign ux.md, or say what to change.

## Surprises
- segno, the reference encoder used for the QR fixture, pads a byte-aligned stream with an extra zero byte. The fixture was made with that line corrected (noted in `tests/unit/qr.test.ts`).
- The container was recycled mid-unit; `bash scripts/cloud-setup.sh` rebuilt `bhendi_bazaar_ci`.

## How to verify
- `npx vitest run tests/unit/qr.test.ts tests/unit/status-handoff-ui.test.tsx tests/unit/portal-nav.test.ts`
- `tests/integration/status-handoff.test.ts` on `bhendi_bazaar_ci`
- By hand (spec A2): open the email link on an Android phone and an iPhone. Share to Status should open WhatsApp with the picture, with the caption on the clipboard. On a desktop, the QR should open the same page on the phone.
