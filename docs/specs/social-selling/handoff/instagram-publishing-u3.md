# instagram-publishing unit 3 — Fields, place search, AI note

- **Status:** done
- **Verified:** 2026-12-03
- **Commit:** `instagram-publishing unit 3: fields, place search, AI note [CONTRACT]` (see the branch log)

## What it built
The composer's "More for Instagram" fold (tag people on a picture, up to 3 collaborators, a location from
search), preview tabs "Instagram post" (Square / Portrait chips set `aspect`) and "Instagram story" (fitted on a
blurred fill), and the AI-picture note above the action bar (spec A6). The fields save with the draft and schedule.

## Files
- `src/components/social/post-instagram-fold.tsx`, `instagram-fold.ts` (pure rules), `useInstagramPlaces.ts`,
  `post-composer.tsx` (fold, note, preview), `usePostDraft.ts` (`instagram` in content; `bodyOf` shared with schedule),
  `postsApiClient.searchPlaces`, copy `INSTAGRAM_FOLD_COPY`.
- `src/lib/validation/schemas/post.schema.ts` — `fields` by kind [CONTRACT]; `server/social/post.service.ts` `fieldsOf`
  parses each with its plug's schema; `post-destination.repository.ts` `setDraftKinds`/`plan` write them.
- `PostDraftDTO.fields`, `PostMediaDTO.aiMade`, `MediaAssetDto.aiMade` (from the transform's AI mark).
- `server/channels/instagram-fields.types.ts` (DTOs), `instagram/fields.ts` (`locationName`, story schema refusing
  collaborators/location), `instagram-places.service.ts`, `providers/meta/instagram-places.ts`,
  route `GET /api/org/[orgId]/channels/instagram/places` (Social selling; `limitShop` account).
- The draft create/save routes now import the plug modules (fields are parsed by the plug).

## Decisions
Q9, Q10 implemented. Q18 (no AI-label parameter in the API; note says mention it in the caption), Q19 (Pages
Search under the app token; error line added to ux.md), Q20 (one fold for the post, fitted per place on send).

## Surprises
- `z.partialRecord` is needed for enum-keyed optional records (zod 4).
- Place search needs Meta's Page Public Metadata Access on the app: verify on dev.

## How to verify
`npx vitest run tests/unit/instagram-fold.test.ts` and, against the lane DB, `tests/integration/instagram-fields.test.ts`.
Not walked in a browser at 360px: open New post with Instagram picked, open More for Instagram, tag, add
collaborators, search a place; pick an AI-made picture and see the note; switch preview tabs.
