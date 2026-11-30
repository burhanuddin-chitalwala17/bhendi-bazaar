# inbox-instagram U2 — Source: DM, replies, hide

- **Status:** done
- **Commit:** `inbox-instagram unit 2: Instagram source, private reply, hide [CONTRACT] [MIGRATION]` (this file's commit). Gate green; integration 1027 passed, 7 skipped
- **Verified:** 2026-11-30

## What changed
- `server/channels/instagram/inbox-source.ts` — Instagram's `ConversationSource`: `instagramWindow` (DM free 24 h,
  `HUMAN_AGENT` to day 7, then shut; a comment always open), DMs via `/me/messages` (tagged in days 2–7), a public
  comment reply via `/{top comment}/replies` (words only), a private reply addressed `recipient.comment_id`, hide and
  unhide, seen and typing, `fetchMedia` from Instagram's CDN hosts only. Registered when `conversation-source.service`
  loads (`registerBuiltSources`); tests that `resetConversationSources()` call it again in `afterAll`.
- `server/channels/providers/meta/instagram-messaging.ts` — its Graph calls. `meta-limits.ts` gains the 24 h / 7 day figures.
- Port: `OutgoingMessage.privateReplyTo`, optional `setCommentHidden` and `privateReplyClosesAt`; service gains
  `.actions`, `.privateReplyClosesAt`, `.setCommentHidden` (an `ActionOutcome`, no lease: hiding is idempotent).
- Inbox: `inboxSendService.privateReply` (claim, DM thread and queued row in one transaction; not held — Q12);
  `deliver` skips the DM's window for a private reply; `inboxActions.setCommentHidden` (stored only once Instagram did it).
- Route `POST …/inbox/conversations/[id]/actions` (`conversationActionSchema`), `replyApiClient.privateReply` /
  `.setCommentHidden`, feature-registry line.
- Migration `20261130130000_inbox_instagram_actions`: `Conversation.privateReplySentAt`, `privateReplyConversationId`,
  `Message.hidden`. Additive.
- `ThreadDTO.conversation.actions` / `.privateReply`, `MessageDTO.hidden`. Contract in `docs/contracts/inbox.md`.

## Seams for the next unit
- U3 (reconcile, access-off): a send answering "messaging not allowed" surfaces as `SOCIAL_ERROR.PERMISSION` from
  `conversationSources.send`; D6 wants it to call connect-instagram's `markMessagesOff`. The recovered message's
  dedupe key is `<orgId>:instagram:<mid>` (`inboxIntake.messages`), so a synthetic event with Meta's `mid` lands once.
- The thread UI (reply-box switch, ⋯ Hide, "Answered by DM ›", greyed hidden comment) reads the DTO fields above;
  no unit of this TRD draws them (Q12) — inbox-core U5's thread.

## Review (fresh context) and what changed for it
- Fixed: a client id reused on another comment no longer answers with, or claims for, the wrong comment; a hide
  Instagram answers `success: false` is a failure; `fetchMedia` is capped at 25 MB and its host check tested;
  `{ reply }` wraps the private reply's answer; a comment thread's person follows its top comment (Q13);
  `prisma format` churn left out of the schema diff.
- Not fixed here: an Instagram echo of our own send arriving before `markSent` (or after an `UNCERTAIN`) lands as a
  second "From the app" row. inbox-core's intake rule, not this unit's; worth settling the matching member row
  instead when U3 touches intake.
- Accepted: a private reply's 7 days are checked when written, not again at Try again (Q12).

## Surprises
- No source was registered anywhere before this unit; Instagram's is the first.

## How to verify
- `npx vitest run tests/unit/instagram-inbox-source.test.ts` (A2, A3, request shapes, A5 calls).
- Integration (local db): `tests/integration/inbox-instagram-send.test.ts` (A4 once and racing, 7-day close, A5 round trip).
