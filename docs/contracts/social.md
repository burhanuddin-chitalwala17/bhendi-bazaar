# Contracts — social

- **Verified:** 2026-11-25
- **Covers:** `server/social/*.types.ts`

The social shapes that cross the browser/server boundary. Rules, the error envelope and pagination are in
[CONTRACTS.md](../CONTRACTS.md); read those first.

## social-selling/post-composer

A post as the composer edits it (`server/social/post.types.ts`, D1, D3). **`PostDraftDTO`**: `id`, `version`
(what the next save must carry), `state` (`POST_STATE`), `caption`, `mediaIds` (ordered), `productIds`,
`destinations` (`POST_DESTINATION_KIND`s picked), `scheduledAt` (ISO or null) and `updatedAt` (ISO).
`POST /api/org/{orgId}/posts` takes `postDraftSchema` (`src/lib/validation/schemas/post.schema.ts`) and answers
201 `{ post }`; `PUT /api/org/{orgId}/posts/{id}` takes `postDraftSaveSchema` (the same fields and `version`) and
answers `{ post }`, or 409 when the version is stale or the post is no longer a draft, after which
`GET …/posts/{id}` answers the stored `{ post }`. `POST …/posts/{id}/duplicate` answers 201 `{ post }`, a new draft.
A picture not ready in the shop's library is 400 on `mediaIds`, another shop's product 400 on `productIds`.
Every route needs Social selling.

`POST …/posts/{id}/schedule` takes `postScheduleSchema` (the draft's fields, `version`, and `at`: an IST minute
`"2026-11-28T18:00"` or null for now) and answers `{ post }` with `state` `SCHEDULED`, or `SAVED` when no picked
destination's platform is connected (Q13). It is also how a scheduled post is edited (Q16); 409 when the version is
stale or publishing has started; 400 naming `mediaIds`, `destinations`, `caption` or `at` for what cannot publish.
`POST …/posts/{id}/cancel` answers `{ post }` with `state` `CANCELLED` (again on a repeat), 409 once publishing started.

**`PostDestinationPlug`** (`server/social/destinations.ts`, D2) is what a destination's platform half implements:
`kind`, `accepts(shape)`, `fieldsSchema`, `connectionNeeded(orgId)`, and `publish(DestinationToPublish)` answering a
`PublishOutcome`: `published` (platform id, permalink), `ready` (a Status handed to the shop), `waiting` (not connected
at its time; not retried) or `failed` (our code and words, `temporary` retried three times).

The Posts page reads **`PostListPageDTO`** (`rows` of `PostListRowDTO`: caption's first line, first picture, its
`PostDestinationDTO`s, `worst`, `failed`, and `week` on Published; `nextCursor`) and **`PostTabCounts`** from
`server/social/posts.read.ts` (D9).
