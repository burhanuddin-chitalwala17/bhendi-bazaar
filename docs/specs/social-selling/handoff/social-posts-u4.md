# social-posts unit 4 — Make a picture, Write a caption, price note (UI)

- **Status:** done
- **Feature:** `ai-images/social-posts` (Q49 implemented; Q56 added)
- **Commit:** `social-posts unit 4: picture, caption, price screens` on `meta-whatsapp-connector` (this file ships with it)

## What changed
- **Make a picture** beside Add pictures (`src/components/social/post-ai-tools.tsx` `PostPictureMaker`, hook
  `useSocialPicture`): saves the draft, reads `GET /api/org/[orgId]/posts/[id]/picture` (new route, Social selling)
  and opens `StyledShotDialog` with its new `social` prop: preset shape, the products' photos (the first is sent as
  the photo, Q56), post examples, an **Add words** row (chips + Your words ≤40), quote and request with purpose
  `social` and lettering picks; Working adds "Checking the words on your picture…". Locked behind Image enhancement.
- **Write a caption** above the caption (`caption-writer.tsx`, `useCaptionWriter`): language chips (remembered on
  the device), Writing… with a shimmer, Replace sheet (Replace / Add below), Write again, retry line, the no-product line.
- **Price note** in the composer (`CaptionPriceNote`, `useCaptionPrice`; `usePostDraft.adopt` takes the server's
  saved caption) and on the post detail (`PostPriceNote`, for a scheduled or saved post); a held place's
  **Publish as is** opens the sheet (Schedule as is stays). `postsDAL.detail` now reads price changes for those posts.
- Pure rules: `src/components/content/social-picture.ts`, `src/components/social/caption-view.ts`.
- Copy: `styled-shot-copy.ts` (`social`), `social-copy.ts` (`CAPTION_WRITER_COPY`, `makePicture`, `couldNotOpen`).
- `file-cohesion.test.ts` RECORDED gains `post-ai-tools.tsx` (content, social, subscriptions) with its reason.

## Seams for the next units
- `StyledShotDialog social={presets}` opens a post picture from anywhere that has presets.
- `captionApiClient.priceChanges(orgId, postId, signal)` now takes a signal.

## Surprises
- Improve with AI's request needs a photo; a post picture has none, so its first picture to follow stands in (Q56).
- Review (fresh context) found 10 items; fixed: LockedAction, close labels on both sheets, Schedule kept on a held
  place, full carousel refused before paying, the quote waiting for presets, the photo pinned per run, Edit offered
  when no swap fixes the caption, only 409 shows the server's words. Not changed: Update price resets the note,
  since the answer's `changes` are the ones it applied, not ones left.

## How to verify
`npx vitest run tests/unit/social-posts-screens.test.ts`; `npm run gate`; full `npm run test:integration` green
(141 files). Not walked in a browser at 360px: walk journeys 1, 2, 4, 5 on the preview.
