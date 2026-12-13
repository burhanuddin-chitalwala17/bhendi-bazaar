# Contracts — inbox

- **Verified:** 2026-12-06
- **Covers:** `server/inbox/*.types.ts`

The inbox's shapes that cross a domain or the browser/server boundary (social-selling/inbox-core). Rules, the
error envelope and pagination are in [CONTRACTS.md](../CONTRACTS.md); read those first.

## social-selling/inbox-core — reads (unit 2)

Shapes in `server/inbox/inbox-view.types.ts`, queries in `src/lib/validation/schemas/inbox-read.schema.ts`. A
sealed column never leaves: bodies and previews arrive opened, or null when there is none or it will not open.

- `GET /api/org/{orgId}/inbox/conversations?platform=&filter=&q=&cursor=` answers **`ConversationPageDTO`**
  (`rows` of **`ConversationRowDTO`**, `next` cursor or null; 30 a page) plus `after`, the change cursor to poll
  from. `filter` is `needs-you`, `unread` or `auto`; Needs you rows come first, oldest first, then the rest newest
  first. `q` searches the tab by name or handle prefix, or a phone's last four digits (one page, no message text).
- `GET …/inbox/conversations/{id}?before=` answers **`ThreadDTO`** (the conversation with `reply` and
  `lastInboundAt`, `messages` oldest first as **`MessageDTO`**, `older` cursor) plus `after` and `messagesAfter`.
  A LOCATION message carries `location` (`place`, `latitude`, `longitude`) and a null `body`. Reading never
  marks it read.
- `POST …/inbox/conversations/{id}/read` takes `{ seenThrough }` (the `lastMessageAt` the member saw) and answers
  `{ unread }`: a message newer than that keeps it unread.
- `GET …/inbox/counts` answers **`InboxCountsDTO`**: `menu` (conversations Needs you or Unread) and per platform
  `needsYou` and `unread`.
- `GET …/inbox/changes?after=&conversationId=&messagesAfter=` answers **`InboxChangesDTO`** (changed rows in
  change order, the named thread's changed messages, and the cursors to send next), or **304** when nothing
  changed. Change numbers are decimal strings (bigint).

## The screens (unit 5)

The thread's `reply` is **`ReplyBoxDTO`** (`state`: `REPLY_BOX`, the source's `REPLY_WINDOW` plus `disconnected` and
`not_ready`; `closesAt` and `freeEndedAt`, ISO or null), asked of the source on every read, never stored (decisions
Q27). A held `MessageDTO` carries `sendAfter` (ISO), null in every other state. `inboxRead.tabs(orgId)` answers
**`InboxTabDTO[]`** (`platform`, `connected`). `GET …/inbox/messages/{id}/media` answers the file's bytes with its type,
fetched through the platform for the shop's own connected account, 404 otherwise; Social selling. Channels'
`socialOwners` gains `platformsOf(orgId)` and `connected` on `SocialOwner`; `conversationSources` gains
`fetchMedia(orgId, platform, connectionId, ref)` (null, never a platform's error). **`ShareableRequestDTO`** (`id`,
`title`) in `inbox-privacy.types.ts` is what the share sheet offers.

## Needs you and waiting (unit 4)

**`inboxWaiting.markNeedsYou(conversationId, reason)`** — an automation hands a thread to the shop; `reason` is one
of `NEEDS_YOU_REASON` (`handover`, `unanswerable`). Unknown thread: `NotFoundError`. A member's send clears it (D6).
The inbox emits `conversation-waiting` to notifications with facts `{ conversationId, platform }`, once per
waiting spell (decisions Q19); `inboxWaiting.stillWaiting` is that kind's still-open check, listed in
`server/notifications/still-open.registry.ts`.

## Privacy (unit 4)

`server/inbox/inbox-privacy.types.ts` (D9, R14). **`SupportShareDTO`** (`conversationId`, `requestId`, `until`
ISO). **`InboxPrivacyDTO`** (`opens`: `ChatOpenDTO[]` — `id`, `at`, `conversationId`, `person` (null once the chat
is deleted); `shares`: live shares with `person`) never carries a message body or who at support opened it.
**`SharedMessageDTO`** is what support's one open under a live share returns. Body of a share: `supportShareSchema`
(`requestId`, one of the shop's open requests, else a `DomainError` on `requestId`).

A person's deletion request reaches the inbox through the `inbox` forgetter (`server/shared/social-events/forget.ts`).

## Sending (unit 3)

`POST /api/org/{orgId}/inbox/conversations/{id}/messages` takes `replySchema`
(`src/lib/validation/schemas/inbox-reply.schema.ts`: `clientId` (a UUID the box makes once per reply), `text` ≤ 1,000,
optional `mediaId` from the shop's library; text or a picture) and answers 201 `{ message: SentReplyDTO }`
(`server/inbox/inbox-send.types.ts`: `id`, `state` (`MESSAGE_STATE`, `HELD` here), `sendAfter` (ISO, when it goes)).
The same `clientId` again answers the first reply. 409 when the platform has no inbox yet or its window allows no free
reply; 400 on `mediaId` for a picture not ready in the shop's library.
`POST …/inbox/messages/{id}/undo` answers `{ reply: UndoneReplyDTO }` (`text`, `mediaId`) while the reply is held, 409
after. `POST …/inbox/messages/{id}/retry` re-queues a `FAILED` reply and answers `{ message: SentReplyDTO }`
(`QUEUED`), 409 for any other state. A failed row's `errorCode` is a `SOCIAL_ERROR` code the UI words. Every route
needs Social selling.

`inboxSendService.sendAutomatic({ orgId, conversationId, key, text })` is the automations' send: no hold, no pause,
idempotent on the caller's `key`. `sendAutomaticToPerson({ orgId, platform, personKey, key, text })` sends the same to
the person's DM thread, found by the key their message carried, and answers `null` when there is none (consent-core
Q19). `inboxRead.hasConversationWith(orgId, platform, { phoneE164, personKey })` answers whether the shop has any
thread with that person.

Comment-automations unit 1 adds two more. `inboxSendService.privateReplyAutomatic({ orgId, platform, commentId, key,
text })` is a comment's one private reply from an automation (the same claim as a member's, unheld, pausing
nothing), answering `AutomaticPrivateReply`: `{ outcome: "queued", reply: PrivateReplyDTO }` or `{ outcome }` one of
`PrivateReplyRefusal` (`not-ready`, `not-here`, `closed`, `taken`). `publicReplyAutomatic({ orgId, platform, commentId,
key, text })` answers under the comment and returns false when it cannot. An automatic private reply that meets the
rate limit is retried up to `AUTOMATIC_RATE_LIMIT_ATTEMPTS` times, its pause doubling to
`AUTOMATIC_RETRY_CAP_SECONDS`; every other reply keeps its one retry.

Enquiry-autoreplies unit 1 adds one read. `inboxRead.forAutomaticReply(orgId, platform, messageId, since)` answers
**`AutomaticReplyContext`** (`inbox-view.types.ts`) for a person's message the inbox stored, or null when it has not:
`{ conversationId, isDm, firstFromPerson, botPausedUntil, needsYou, personName, automaticSince }`, where `firstFromPerson` is true for
exactly one message per chat (a tie in time goes to the lower row id) and `automaticSince` counts automatic replies in
the chat since `since`. Flags and counts only, never a body.

Enquiry-autoreplies unit 2 adds **`inboxSendService.typing(orgId, conversationId)`**: "typing…" in a DM through the
source, a courtesy that never throws (channels' `conversationSources.typing(orgId, platform, ref)`);
**`inboxRead.hasAutomaticReply(orgId, key)`**; and `sendAutomatic`'s optional `unlessPaused`, which refuses with a
`ConflictError` when a member's reply pauses the chat, checked under the feed lock a member's send takes. A member's
reply now pauses automatic replies for the shop's `botPauseHours`, read from campaigns' `messagingSettingsService`
(enquiry Q5, Q7); the constant `BOT_PAUSE_HOURS` is gone.

Enquiry-autoreplies unit 3 adds `sendAutomatic`'s optional **`buttons`** (**`ReplyButtons`**, `replyButtons` in
`inbox-send.types.ts`: up to 13 `{ payload, title }`), kept on the row's new `Message.buttons` and handed to the source
at send; and **`inboxRead.automaticReplyCounts(orgId, suffixes, since)`**: automatic replies since a time, by the last
part of their caller's key.

## Instagram's comment actions (inbox-instagram unit 2)

`POST /api/org/{orgId}/inbox/conversations/{id}/actions` takes `conversationActionSchema`
(`src/lib/validation/schemas/inbox-reply.schema.ts`), one of:
- `{ action: "private_reply", clientId, text }` (text 1–1,000) — answers 201 `{ reply: PrivateReplyDTO }`; **`PrivateReplyDTO`**
  (`server/inbox/inbox-send.types.ts`: `message` (`SentReplyDTO`, `QUEUED`: not held) and `conversationId`, the DM
  thread it went into). 409 with "You've already sent a DM for this comment.", "Private replies close 7 days after a
  comment.", "Only a comment can be answered by DM." or, before the top comment has landed, "This comment hasn't
  reached your inbox yet."; the same `clientId` again answers the first.
- `{ action: "hide_comment" | "unhide_comment", messageId }` — answers `{ comment: HiddenCommentDTO }`
  (`server/inbox/inbox-actions.types.ts`: `id`, `hidden`) once the platform did it; 409 when it did not, 404 for a
  message that is not a person's comment in that thread.

`ThreadDTO.conversation` gains `actions` (`CONVERSATION_ACTION` values the platform declares for the thread) and
`privateReply` (null for a DM; else `sentAt`, `conversationId`, `closesAt`, all nullable). `MessageDTO` gains `hidden`.
Needs Social selling.

## Instagram's re-read and message access (inbox-instagram unit 3)

`ConversationPageDTO` (the list and the search) gains `notes`: `INBOX_TAB_NOTE` values for the tab's line above the
list (`server/channels/conversation-source.types.ts`). `messages_off` while the account is connected and Meta's last
refusal for message access is newer than any message in and any read Instagram answered; the tab shows ux journey 5's note with **Show me how**. A
message the platform's webhook missed arrives like any other: no new shape.

## WhatsApp's templates and statuses (inbox-whatsapp unit 2)

`GET /api/org/{orgId}/inbox/conversations/{id}/actions` answers `{ templates: ChatTemplateDTO[] }` (campaigns): the
approved templates a WhatsApp chat can send, each with `pricePaise`, its words filled as the buyer reads them
(`preview`) and its `values`; empty on a thread whose platform does not declare `send_template`. `POST` on the same
route takes `{ action: "send_template", clientId, templateId }` (`templateReplySchema`) and answers 201
`{ template: TemplateReplyDTO }` (`message`: a `SentReplyDTO`; `errorCode`: campaigns' skip or hold reason when it did
not go, else null); a repeated `clientId` answers the first; 422 for a template the thread cannot send, 409 on a
thread that takes none. The row is `kind: TEMPLATE`, `QUEUED` until Meta's statuses move it, or `FAILED` with that
`errorCode`. Try again on it answers 409: a template is chosen again. A status's `callbackRef` now also matches a
template row by campaigns' send id.

## The order card and files (inbox-whatsapp unit 3)

`GET /api/org/{orgId}/inbox/messages/{id}/order` answers `{ card: OrderCardDTO }` (`server/inbox/inbox-order.types.ts`)
for an inbound `CART` message in the shop's DM: `lines` (`OrderCardLineDTO`: `productId` or null for an item that maps
to none of ours, `name`, `thumbnail`, `quantity`, `unitPaise` today or null, `state` `in_stock` · `out_of_stock` ·
`gone`), `totalPaise` and `inStock` (the in-stock lines only), `windowOpen`, `linkSentAt` (ISO, the newest link) and
`order` (`{ id, code }` once a link became one). Computed on every read; the cart's own prices never reach us. `POST`
takes `{ clientId }` (`orderLinkSchema`) and answers 201 `{ message: SentReplyDTO }`: a checkout link of the in-stock
lines, sent as the member's held reply; 409 outside free replies, 422 when nothing is in stock, 404 for any message
that is not this shop's cart. `GET …/messages/{id}/media` now serves WhatsApp's files too.

## Comment-to-DM's activity (comment-automations unit 2)

`inboxRead.commentAnswers(orgId, entries)` takes `{ commentId, messageId | null }[]` and answers a `Map` of
**`CommentAnswerDTO`** (`server/inbox/inbox-view.types.ts`: `commentId`, `personName`, `personHandle`, `text` (the
comment, unsealed), `conversationId` (the DM's thread when `messageId` names one, else the comment's), `dmState`); a
comment the inbox does not hold is absent. `inboxRead.stillSending(orgId, messageIds)` counts those HELD, QUEUED or
CLAIMED. Read by [automations](automations.md).

## The `ConversationSource` port (channels)

`server/channels/conversation-source.types.ts`: what a platform's inbox implements inside channels (inbox-core D7):
`window`, `send`, `markRead`, `typing`, `fetchMedia`, `actions`, and for a platform with comments
`setCommentHidden` and `privateReplyClosesAt`. `OutgoingMessage.privateReplyTo` names the comment a private reply
answers. A source registers with `registerConversationSource` (Instagram's is registered when the service loads);
the inbox reaches it only through `conversationSources` (`.has`, `.window`, `.send`, `.actions`,
`.privateReplyClosesAt`, `.setCommentHidden`, `.fetchMedia`, which answers an `ActionOutcome`, `.tabNotes`),
which answers a `SendOutcome` (`sent` with the platform's id, `busy`, `not-sent` with a `SOCIAL_ERROR`, `uncertain`)
and never throws a platform's error. `ReplyWindow` is `REPLY_WINDOW` (`open`, `human_agent`, `template_only`, `shut`)
and `closesAt`; a free reply goes only in `FREE_REPLY_WINDOWS`. `OutgoingMessage.buttons` (enquiry-autoreplies D7) carries
**`ReplyButton`**s `{ payload, title }`; each source draws them within its own limits (Instagram: quick replies, 13,
titles cut to 20). An optional **`setStarterQuestions(connectionId, items)`** sets the profile's questions (Instagram's
ice breakers, 4); `conversationSources.setStarterQuestions(orgId, items)` calls it for each connected platform that has
it, throwing only a busy or down platform for the job to retry. An optional **`catalogueProducts(connectionId, retailerIds)`**
(inbox-whatsapp D4) maps a cart's item ids to our product ids; `conversationSources.catalogueProducts(orgId, platform,
connectionId, retailerIds)` answers an empty `Map` for a platform without it or a connection not the shop's.
An optional **`personProfile(connectionId, personKey)`** (inbox-instagram Q16) answers a **`PersonProfile`**
`{ name, handle }` for a platform whose messages carry only the person's id (Instagram); `conversationSources.namesPeople(platform)`
says whether one has it, and `conversationSources.personProfile(orgId, platform, connectionId, personKey)` answers a
**`ProfileOutcome`**: `found` with the names, `none` (no source, a connection not the shop's and connected, or a refusal
that will not change), or `later` (the platform down, busy or unsure), never a platform's error.

Product-answers unit 1 adds **`inboxContext.setProductContext(orgId, conversationId, { productIds, source })`**
(`inbox-context.service.ts`): what a DM is about, last one wins, written as **`ProductContext`** (`inbox.types.ts`:
`{ productIds, source, at }`, `source` one of `PRODUCT_CONTEXT_SOURCE`: catalogue item, product link, story reply,
shared post, comment DM). False when the chat is not this shop's DM. `AutomaticReplyContext` gains `productContext`
(null when nothing concrete named a product, or a stored shape no longer reads).
Product-answers unit 2 adds **`PRODUCT_CONTEXT_SOURCE.PICKED`**: the buyer tapped the product among which-one's buttons.
Product-answers unit 3 adds **`inboxRead.rows(orgId, ids)`**: the `ConversationRowDTO`s of the shop's chats among
`ids`, newest first; another shop's or a deleted one is absent.

## social-selling/inbox-core — the deferred extras (decisions Q28)

`GET …/inbox/messages/{id}/media` for a member's reply with a library picture answers **302** to the picture's
stored 800-wide copy (ADR-0075), `Cache-Control: private, max-age=300`; 404 once it left the library. A buyer's file is unchanged
(bytes through the platform). `inboxRead.media` answers `{ location }` for the first, `{ bytes, mimeType }` for the
second. Catalog's `mediaAssetService` gains `readyImageUrl(orgId, assetId, width)`: a ready photograph of this org's at
that stored width, or null.

**`inboxDetails.of(orgId, conversationId)`** (`server/inbox/inbox-details.service.ts`) answers **`ConversationDetailsDTO`** (`products`: `DetailsProductDTO[]`
— `id`, `name`, `archived` — from the chat's product context through catalog's `productService.forMessage`; `orders`:
checkout's `ShopBuyerOrderDTO[]` by the chat's phone number and by the orders the checkout links sent in it became (an order card's link by its cart message, an automatic reply's by its key, read through cart's `checkoutLinkService.ordersFrom` — inbox-core Q31); `consent`: audience's `ChatConsentDTO`
through `whatsAppConsentForChat` on a DM whose source sends templates, null elsewhere — inbox-core Q30). A member's reply to a comment with a
`mediaId` is refused 400 on `mediaId`; 404 for another shop's chat. The thread
page reads it once; `ThreadView` takes it as `details`.

**`InboxTabDTO`** gains `handle` (the shop's @username on the platform without the @, null where none is known: WhatsApp
has none), so the first-use line says "When someone messages @handle". Channels' `socialOwners.platformsOf` answers
`handle` on each `SocialPlatformState` from the connection's `externalUsername`.

## social-selling/inbox-core — the post on top of a comment thread (decisions Q29)

**`inboxPost.of(orgId, { kind, postRef })`** (`server/inbox/inbox-post.service.ts`) answers a **`ThreadPostDTO`** (`inbox-view.types.ts`; the fields of social's `PlatformPostDTO`)
for a comment thread whose `postRef` is one of the shop's posts, read through `postService.onPlatform`; null for a DM, a
comment naming no post, or a post made in the platform's own app. The thread page reads it once and draws it above the
messages; null on a comment thread reads "A post on Instagram", with no link. No route.
