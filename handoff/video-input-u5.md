# Handoff — video-input U5 (what we found, Write it for me from the read, adoption, privacy sentence; the last video unit)

- **Written:** 2026-12-23, lane 2, branch `ai-listing-lane2`. Local build mode: committed, never pushed. [CONTRACT]: `VideoReadDTO.gallery` and `VideoUseDTO.gallery` are new. No migration.
- **State:** done, reviewed in a fresh context. Closes A4-A8, A10 on screen. Q9 `implemented (unit 5)`.
- **Lane note:** will conflict on merge: docs/ARCHITECTURE counts, `docs/contracts/{content,listing}.md` (the two `gallery` fields), `Verified` dates.

## What shipped
- Server (small): `product-gallery.repository.ts` (new; `product-lookup.repository.ts` is at its size pin) read through `productService.galleryOf`; `VideoReadDTO.gallery` while the read is offered, null once used and on a product on sale; `VideoUseDTO.gallery` after the frames join; `VIDEO_SUGGESTION_MODE` moved to `video.constants.ts` (the browser may not import `node:crypto`).
- `components/listing/video/`: `WhatWeFound.tsx` (D5: four frames to tick, "{n} of 4 ticked", "The clearest moments", the words in a box, Write it for me, the privacy line; Empty, no words, no frames, expired, used elsewhere), `useVideoRead` (ticks in order ticked, room limit, words), `useUseVideo` (one call at a time; `ALREADY_USED`/`EXPIRED`/`NOT_READ` read from `details[0].message`), `video-use.ts` (pure: what a use means, the read's own suggestion shown as a reply, gallery merge, on-sale add).
- `useVideoWatch`: an expired read is now `EXPIRED` (the card says so); after `DONE` with "show to buyers" it keeps looking until the draft's gallery holds the video, so the job's own append is adopted. `useVideoAdd`: `onGallery`, `found`, `used`; the chat's watch stays on once a video is in flight.
- Form: `PhotosVideo` shows the card where the link was; `useFoundInForm` saves, uses, adopts, then shows the read's suggestion (no call) or asks with `readId`; `useDraftAutosave.adoptVersion` (only ever forward) is what keeps the frames and a shown video; `useSuggest.ask({follow, notes})` names the read and keeps it for Try again; `AssistPanel` takes numbers heard into its existing rows (only Yes fills).
- Chat: card in `ChatCards`; `useFoundInChat`; `useChatPhotos.adoptGallery`; numbers heard wait for the numbers card's turn. Admin: the same form and `team` flag (twin routes tested).
- Privacy: `videoNotice` as its own paragraph after the voice one.

## For the owner
- **Privacy wording is ux.md's, still owner-pending (programme Q28).** No-training claim not added.
- Photos changed answers: `photos_changed` from use or from the ask both show "Write it again?"; nothing charged.

## Left open
- The chat's ready line / sale-preview (lane 3) untouched. The chat has no team card (the team's chat has no photo sheet).
- The frame pictures use `next/image` with signed private links (5 min): a stale card after 5 min shows broken pictures until the next poll (30 s) re-signs them.

## Only a phone can confirm
Frames rendering from the private store's signed links, tick targets at 390px, the card in a long chat, a real shown video playing after the gallery append. Phone width was not viewed (no `.env.local` or sign-in in this worktree).

## Verify
`npx vitest run tests/unit/video-found.test.tsx tests/unit/video-found-form.test.tsx tests/unit/video-found-chat.test.tsx tests/unit/video-link.test.tsx tests/unit/chat-cards.test.tsx tests/unit/assist-form.test.tsx` and `tests/integration/video-use.test.ts`.
