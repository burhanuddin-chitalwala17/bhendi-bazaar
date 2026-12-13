# post-composer unit 4 — Posts page, post detail and composer (UI)

- **Status:** done
- **Commit:** `post-composer unit 4: Posts page, detail and composer …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q4, Q7 implemented; Q22–Q25 added (failed place's Publish now; retrying line; composer a full page;
  words added in build). Parked: retry minute and Publish-now-while-retrying, drag reorder, most-used times, preview tab per place.

## What changed
- Pages under `src/app/(org)/org/[orgId]/posts/`: the Posts page (`?tab=saved|scheduled|published|failed`, folded
  `drafts`/`cancelled`, `after` paging, weeks on Published), `new`, `[postId]` (detail), `[postId]/edit` (redirects to
  the detail unless a draft or still editable; keyed by version so a stale save's refresh restarts it). "Posts" is its own
  nav item after Channels (`help="posts"`, the Status handoff included).
- `src/components/social/`: `posts-list.tsx` (ResourceList + SelectionBar on Saved), `post-composer.tsx`,
  `post-when-picker.tsx` (`inline` inside a sheet), `post-release-controls.tsx`, `post-detail-actions.tsx`,
  `post-products-field.tsx`, `post-destination-badge.tsx`, `post-view.ts` (pure rules), hooks `usePostDraft` (autosave,
  replaces `/posts/new` with the draft's edit URL once created, flushes on leave), `usePostSchedule`, `usePostRelease`,
  `usePostCommands`; copy in `social-copy.ts`.
- `src/data-access-layer/org/posts.dal.ts` imports the plug modules, then reads `postsRead`.
- Server: `postsRead.detail` → `PostDetailDTO`, `.media` → `PostMediaDTO[]`, `.composerContext` → `PostComposerContextDTO`;
  `mediaAssetService.readyInLibrary`; `REPUBLISHABLE_STATES` (FAILED) through the release route (Q22).

## Seams for the next units
- **ai-images/social-posts U4:** add Make a picture beside Add pictures and Write a caption above the caption in
  `post-composer.tsx` (sections 1 and 3); `usePostDraft().update` takes the new picture as a `PostMediaDTO`.
- **instagram-publishing U3 / comment-automations U3:** "More for Instagram" and module panels go between Products and
  When in `post-composer.tsx`; there is no panel registry yet (YAGNI) — add one when the second panel arrives.
- **social-home U1:** `postsDAL.overview` gives counts, waiting and connections; link `ROUTES.org.posts(orgId, "saved")`.
- The product picker reuses `/api/org/{orgId}/promotions/products` (the shop's own product search).

## Surprises
- No unit had built A3's Publish now; it rides the release route (Q22), moving the post's time to the try's.
- A nested sheet (when picker inside the Schedule sheet) is avoided with `inline`.

## How to verify
`env -u MIGRATE_DATABASE_URL -u CREDENTIAL_KEYS DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/post-detail.test.ts tests/unit/post-view.test.ts`, then `npm run gate`.
Not walked in a browser at 360px in this session: walk journeys 1, 5, 7 and the detail's state rows on the preview.
