# CLAUDE.md — inbox domain

- **Verified:** 2026-12-06
- **Covers:** `server/inbox/**`

> Read the project-wide rules first: [`/CLAUDE.md`](../../CLAUDE.md). Requirements are in [docs/specs/social-selling/inbox-core/](../../docs/specs/social-selling/inbox-core/); every decision is in its `decisions.md`.

## Purpose
A shop's conversations on its social platforms, and every message in them: what the person wrote, what the shop sent from the platform's own app, and (later units) what a member or an automatic reply sends from here. Knows no platform: facts arrive through the sinks, sends leave through the `ConversationSource` port in channels.

## Boundaries
**Owns:** `Conversation`, `Message`, `SupportGrant` and `SealAccess`. **Does not own:** Meta's payloads or tokens (channels, which hands neutral facts from `server/shared/social-events/`), the sealing key (`server/shared/seal/`), or who a connection belongs to (asked of `channels/social-owners.service`).

## Rules
- **Sinks are idempotent on the dedupe key** (D2, R12): `<orgId>:<platform>:<message id>` (a file beyond the first adds `#n`; comments, reactions and edits add their own word). A drain that hands a fact again writes nothing and moves no cursor.
- **A thread with no name asks the platform once** (inbox-instagram Q16): an Instagram DM names only an id, so the intake queues `inbox.name-person` (one per thread a day) for a DM thread with neither name nor handle; the job asks `conversationSources.personProfile` and fills only empty fields. Never on the message's path.
- **Platform time orders a thread** (hazard: late delivery). A message's `sentAt` is when it happened; only one at least as new as the newest moves the preview and the unread flag.
- **Our own send's echo is our row, once** (inbox-instagram Q15): an echo the platform does not say another app sent is attached to the oldest of our sends in the thread that says the same and has no echo yet, claimed on `echoedAt` being empty; its id becomes the row's `platformMessageId`, so receipts and reactions naming it land there. Anything else is the shop's own reply from the platform's app (`APP`).
- **A status only raises a row** (D2): `STATE_RANK` in `inbox.types.ts`, applied in one conditional statement scoped to the shop.
- **Bodies and previews are sealed before they are written** (A-D12), bound to their own row (`Message` / `Conversation`). No file outside this domain names a sealed column, and no log or `admin.*` file here does: `tests/unit/sealed-columns.test.ts`.
- **A cart's and a location's body is sealed JSON, not words** (`STRUCTURED_KINDS`, `LocationBody` in `message-rows.ts`; inbox-whatsapp Q12): the list names them by kind, never by a preview.
- **A person's new id moves their DM thread in place** (`person-rekeyed`, inbox-whatsapp D1), unless a thread already holds the new id.
- **Every write takes a fresh `changeSeq`** (except `waitingEmittedAt`, which no screen shows and the trigger ignores, so the cross-shop sweep takes no shop lock) from its table's sequence (A-D14, decisions Q17); a message's change also bumps its conversation, so the list's cursor sees every change.
- **Waiting is told once a spell** (D5, decisions Q19): `waitingEmittedAt` is claimed by the sweep and cleared where a thread starts waiting again. The sweep and retention are woken by `enqueueLater`, never a schedule slot.
- **Support opens a chat only through a live share, and every open is logged first** (D9, Q21): `inboxPrivacy.openForSupport`. Nothing outside this domain calls `seal.open`: `tests/unit/sealed-columns.test.ts`.
- **Retention pulls, it is not told** (D10, Q20): a thread's `accountRef` against channels' `socialOwners.settledBefore`.
- **A send is a row before it is a call** (D6, ADR-0090): a member's reply is written `HELD` with its `inbox.send` job in one transaction, so a closed tab still sends. The job is due at once and waits out `sendAfter` (the hold, a busy lane, the retry's pause) itself, because the queue wakes a worker only for a job due now; a wait over 30 s goes back to the queue. Undo and the job's release are both conditional on `HELD`, so exactly one wins. The job claims `QUEUED → CLAIMED` and only a count of one calls the platform through channels' `conversationSources`. Only a platform's "not sent" (`rate_limited`, `unavailable`) is retried, once (Q9), except an automatic private reply at the rate limit, which waits it out over hours (comment-automations Q13); a row found `CLAIMED` on a later run, or a call that may have gone, is `UNCERTAIN`, never sent again. A reply clears Needs you and pauses automatic replies (`botPausedUntil`).
- **The database assigns `changeSeq`, after a per-shop lock held to commit** (trigger `inbox_take_change_seq`, decisions Q23), so a shop's numbers commit in order and the feed reads past none in flight; an update that changes nothing keeps its number. **Every write transaction calls `conversationRepository.lockFeed(tx, orgId)` first**: the trigger takes the lock only after its row's lock, so without it two writers deadlock.
- **A template leaves through campaigns' door, never the source** (inbox-whatsapp D3, Q13): `inboxTemplates.send` (`inbox-template.service.ts`) calls `deliverByWhatsApp` and keeps a `TEMPLATE` row linked by `templateSendId`, which statuses match; no inbox job is queued for it, and Try again refuses it.
- **A cart is priced by us on every read, never by the cart** (inbox-whatsapp D4, Q14): `inboxOrders.card` maps its items through the source's `catalogueProducts` and prices them with cart's `checkoutLinkService.preview`; a link holds only the in-stock items and goes as the member's held reply.
- **A comment has one private reply** (inbox-instagram D3, Q12): `claimPrivateReply` is conditional on `privateReplySentAt` being empty, in the transaction that makes the DM thread and queues the row, so the second is refused before any call.
- **The reply box's state is asked, never stored** (D3, decisions Q27): the source's window on each thread read, `disconnected` from channels' `socialOwners`, `not_ready` when the platform has no source.
- **Reads open sealed text only for the shop's own member routes** (`inbox-read.service.ts`); a body that will not open reads as none.

## Structure
| Path | Holds |
|---|---|
| `inbox.types.ts` | The closed sets: kinds, directions, authors, states and their rank |
| `message-rows.ts` | What a message fact becomes in a thread, named lines included; pure |
| `inbox-intake.service.ts` | Facts into conversations and messages, one transaction per fact |
| `inbox.sinks.ts`, `inbox.jobs.ts` | The sinks, the jobs, the forgetter and the person finder, registered when the worker imports `inbox.jobs.ts` |
| `inbox-read.service.ts`, `inbox-view.types.ts` | What members read: list, search, thread with its reply box's state, read state, counts, the change feed (unit 2), the tabs and a message's file (unit 5); a member's library picture answers as its stored copy's address (Q28) |
| `inbox-details.service.ts` | The thread's details panel: the chat's products through catalog, the buyer's recent orders through checkout, by number and by the orders its checkout links became through cart (Q28, Q31), their offers state through audience (Q30) |
| `inbox-post.service.ts` | The post a comment thread opens with, through social's `postService.onPlatform` (Q29) |
| `conversation.repository.ts` | The one writer of `Conversation` (`conversationCare`: Needs you, waiting, retention) |
| `inbox-waiting.service.ts` | Needs you, the waiting sweep and its still-open check |
| `inbox-context.service.ts` | What a DM is about (`productContext`, product-answers D1), set by automations, read back with `forAutomaticReply` |
| `inbox-privacy.service.ts`, `inbox-privacy.types.ts` | Support shares, support's one open, the shop's open log |
| `inbox-retention.service.ts` | Retention (a removal in the platform's app counts as a disconnect, meta-foundation Q10) and a person's deletion, found by username or number |
| `inbox-care.job.ts` | The sweep's and retention's job specs and their wake-ups |
| `inbox-naming.service.ts`, `inbox-naming.job.ts` | A DM thread named from the person's profile through the source, and its once-a-day job (inbox-instagram Q16) |
| `support-grant.repository.ts`, `seal-access.repository.ts` | The one writers of `SupportGrant` and `SealAccess` |
| `inbox-media.ts` | How a message's file is answered: what is served inline, byte ranges; pure |
| `message.repository.ts` | The one writer of `Message`; `outboxRepository` there holds an outbound row's conditional steps |
| `inbox-send.service.ts`, `inbox-send.types.ts`, `inbox-send.job.ts` | Replies: send with a hold, Undo, Try again, `sendAutomatic`, a comment's one private reply by a member or an automation (inbox-instagram D3, comment-automations D4); `deliver` is re-exposed from `inbox-delivery.service.ts` |
| `inbox-delivery.service.ts` | The `inbox.send` job's half (D6): release, claim, the platform call and its outcome, the one retry; the steps sending shares |
| `inbox-template.service.ts` | A template from a WhatsApp thread: the picker's choices and the send through campaigns' door (inbox-whatsapp D3, Q13) |
| `inbox-order.service.ts`, `inbox-order.types.ts` | A buyer's cart as the order card, priced by cart today, and Send checkout link as the member's held reply (inbox-whatsapp D4, Q14) |
| `inbox-actions.service.ts`, `inbox-actions.types.ts` | A comment hidden or shown on the platform, stored once it did (inbox-instagram D4) |
