# Contracts — inbox

- **Verified:** 2026-11-25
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
- `GET …/inbox/conversations/{id}?before=` answers **`ThreadDTO`** (the conversation with `window` and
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
idempotent on the caller's `key`.

## The `ConversationSource` port (channels)

`server/channels/conversation-source.types.ts`: what a platform's inbox implements inside channels (inbox-core D7):
`window`, `send`, `markRead`, `typing`, `fetchMedia`, `actions`. A source registers with
`registerConversationSource`; the inbox reaches it only through `conversationSources` (`.has`, `.window`, `.send`),
which answers a `SendOutcome` (`sent` with the platform's id, `busy`, `not-sent` with a `SOCIAL_ERROR`, `uncertain`)
and never throws a platform's error. `ReplyWindow` is `REPLY_WINDOW` (`open`, `human_agent`, `template_only`, `shut`)
and `closesAt`; a free reply goes only in `FREE_REPLY_WINDOWS`.
