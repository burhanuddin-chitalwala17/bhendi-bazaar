# Contracts — social

- **Verified:** 2026-12-04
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
at its time; not retried) or `failed` (our code and words, `temporary` retried three times). `publish` also takes a `PublishProgress` whose
`saveContainer(id, at)` keeps the platform's container on the destination while it is claimed; the next try's
`DestinationToPublish.container` carries it back, so a retry reuses it (instagram-publishing D2).

**After-schedule hooks** (`server/social/after-schedule.ts`; comment-automations D2): `registerAfterSchedule({ name,
prepare(ScheduledPost) })`; schedule prepares every hook before its transaction (`{ orgId, postId, productIds,
commentable }`) and runs the writes they answer inside it, so posting imports no automation ([automations.md](automations.md)).

**Waiting and held** (unit 3; D5, D6, D8). `POST_DESTINATION_STATE` gains **`HELD_PRICE`** (the caption states a
drafted price the product no longer has; every place showing the caption, not a story) and **`LATE`** (its due job ran
more than 6 hours late); the post goes to `SAVED` while one holds or waits, and each hold emits one `post-held` event
(facts `postId`, key `post-held:<postId>:price|late:<version>`). `POST /api/org/{orgId}/posts/release` takes
`postReleaseSchema` (`destinationIds` 1–50 in `WAITING`, `HELD_PRICE` or `LATE`; `at` an IST minute or null for now;
`asIs`, "Publish as is") and answers a **`PostReleaseResultDTO`** (`released`, `skipped`: post ids; a post changed
since it was read is skipped). 400 on `destinationIds` while a waiting one's platform is still not connected, nothing
moved; 409 when none of them is the shop's and releasable on a post under Saved. `POST …/posts/{id}/caption/price` on a post held for its
price also releases it now with the rewritten caption. **`PostWaitingDTO`** (`postsRead.waiting`): per `kind`, `posts`
waiting and how many are `offered` (their platform connected since). The shared job **`social.connection-ready`**
(`server/shared/jobs/social-posts.job.ts`, `{ orgId, platform }`) is queued by the connect flows in the transaction
that makes the connection healthy (Q14); `social.post-sweep` takes no payload. **`PostWeekDTO`** (`postsRead.week`, Home's
Social selling card, social-home D1): `published`, posts with a place out in the last seven days, each counted once, and
`nextDueAt`, the earliest scheduled post's ISO time or null.

The Posts page reads **`PostListPageDTO`** (`rows` of `PostListRowDTO`: caption's first line, first picture, its
`PostDestinationDTO`s, `worst`, `failed`, and `week` on Published; `nextCursor`) and **`PostTabCounts`** from
`server/social/posts.read.ts` (D9).

**Posts page and composer** (unit 4; Q22). `REPUBLISHABLE_STATES` (`FAILED`): the release route also takes a failed
destination on a post that is `DONE` or `SAVED` (Publish now, one more try; the post's other places keep their state),
refused with 400 while its platform is not connected, like a waiting one. Server pages read **`PostDetailDTO`**
(`postsRead.detail`: `post` as a `PostDraftDTO`, its `destinations`, `media` as **`PostMediaDTO`** — `id`, `kind`, `src`
(picture or poster), `missing` once it left the library — `products` `{ id, name }`, `cancelledBy`) and
**`PostComposerContextDTO`** (`connected` per kind as its plug answers, `lastDestinations`). No new route.

## social-selling/whatsapp-status-kit

The Status plug (`server/social/status-handoff.plug.ts`, D1) answers `ready`: the destination turns `READY` and one
`post-due` event (facts `postId`, key `post-due:<destinationId>`) is emitted in the same transaction.
`POST_DESTINATION_STATE` gains **`SKIPPED`**. `POST …/posts/{id}/status/posted` and `POST …/posts/{id}/status/skipped`
take no body and answer `{ status }`, a **`StatusHandoffStateDTO`** (`postId`, `state`, `missed`: Ready 24 hours past
`dueAt`, `dueAt` ISO or null): `PUBLISHED` (marked by the caller, `publishedAt` now) or `SKIPPED`; the same again on a
repeat, 409 when the Status is not Ready, 404 when the post is not the shop's or has no Status. Both need Social selling.
The handoff page reads **`StatusHandoffDTO`** (`statusHandoffService.page`, D3): `status`, `caption`, `files` (while
Ready: each a **`StatusFileDTO`**, `assetId` the library item to download (a picture's `whatsappStatus` rendition, or a
video as stored), `kind` of **`STATUS_FILE_KIND`** `picture | video`, `previewUrl`), and `readyPostIds`, every Status of
the shop still Ready, earliest due first. An item deleted from the library since the post's time is left out of
`files`; a video's `previewUrl` is its poster, or null.

## social-selling/instagram-publishing (unit 3)

`postDraftSchema` (so save and schedule too) gains `fields`: each picked destination's plug fields by kind
(`{ IG_FEED?: {…}, IG_STORY?: {…} }`). Only the shape is checked at the route; each value is parsed by its plug's
`fieldsSchema` before it is written, a refusal 400 on `destinations` in the plug's words, and a kind not sent keeps
what it had. **`PostDraftDTO`** gains `fields` (each destination's stored fields by kind). **`PostMediaDTO`** gains
`aiMade`, from catalog's **`MediaAssetDto.aiMade`** (the picture or one it was made from is AI-made, ADR-0077).

Product-answers unit 2 adds **`postService.recentProductIds(orgId, posts)`**: the products of the shop's `posts` most
recently published destinations, newest first, each once (which-one's candidates, product-answers D4).

## social-selling/inbox-core (decisions Q29)

**`postService.onPlatform(orgId, platformId)`** answers a **`PlatformPostDTO`** for the shop's destination the
platform published under that id: `postId`, `picture` (the first of its library items still ready, a video's poster;
as stored, for `next/image`; null when none is), `excerpt` (the caption's first line with words in it, cut by character at `POST_EXCERPT_MAX` 120
with "…"), `publishedAt` (ISO or null) and `permalink` (or null). Null when no destination of the shop has that id.
