# inbox-instagram U3 — Reconcile, access-off note

- **Status:** done
- **Commit:** `inbox-instagram unit 3: conversations re-read, message access off [CONTRACT]` (this file's commit). Gate green; integration suite green
- **Verified:** 2026-12-01

## What changed
- `server/channels/instagram-reconcile.service.ts`, `instagram-reconcile.job.ts` — `channels.ig-reconcile`: reads
  `/me/conversations` newest first (25 a page, each with its 20 newest messages) back to the payload's `since`, stores
  what it finds through `metaEventRepository.storeOnce`, asks for a drain. Next run 15 min on (`enqueueLater`, one per
  connection per 15-min slot). Failed run: same `since`; ends once that is 7 days old. 10 pages hit: goes on at once
  from Instagram's page cursor (`after`, `sweepStartedAt`). Quiet 7 days, lost token, no Social selling: stops.
- `server/channels/instagram/recovered-events.ts` — a read message in the webhook's `messaging` shape, keyed by
  `instagramMessageKey` (now shared with `webhook-split.ts`), only those written since `since`; shares and unreadable
  messages handled. `instagram-messaging.conversations` is the Graph read.
- `channels.sinks.ts` — `channels.instagram-reconcile`: a buyer's Instagram message starts the chain.
- Message access (D6): a Send API `PERMISSION` (DM or private reply) in `instagram/inbox-source.ts`, or on the read,
  calls `markMessagesOff`; an answered read calls the new `markMessageArrived(id, null, …)`.
- `conversationSources.tabNotes` → `ConversationPageDTO.notes` (`INBOX_TAB_NOTE.MESSAGES_OFF`), on list and search.
  Contract in `docs/contracts/inbox.md`. Job classified in `feature-registry.ts`. Q14 records all of it.
- `src/components/inbox/tab-notes.tsx` draws it above the list in `inbox-list.tsx` (inbox-core U5 landed mid-unit):
  "Replies from here are off in Instagram" with **Show me how**, connect-instagram's `TurnOnRepliesSheet`.

## Seams for the next unit
- Still undrawn (Q12): the comment thread's Public/Private switch, ⋯ Hide, "Answered by DM ›", the greyed hidden
  comment, and the private-account note (Q14). The DTO fields are there. Until they are drawn the feature is not
  closed (`spec:status`), since that deletes the ux.md they read from.

## Review (fresh context) and what changed for it
- Fixed: the cursor moved past a failed or cut-short read; a chain never ended while reads failed; an answered read
  did not clear messages-off; a moved conversation's older messages were stored; shares came back empty; a failing
  mark could hide the send's own error. Added a test that a second message joins the queued chain.
- Not built: the private-account note (Q14: no privacy field in Instagram Login's account read).

## Surprises
- inbox-core U5 landed during the unit, so the note is drawn here rather than left to it.
- The container restarted mid-unit; `npx prisma generate` and `migrate deploy` were needed before the typecheck.

## How to verify
- `npx vitest run tests/unit/instagram-reconcile.test.ts tests/unit/inbox-tab-notes.test.tsx` (A6 key parity,
  payload shapes, D6 on sends, the note). On a phone: a connection with `messagesOffAt` set shows the note on the
  Instagram tab; Show me how opens the sheet.
- Integration (local db): `tests/integration/inbox-instagram-reconcile.test.ts` (A6 once, aged-out, cursor kept on
  failure, page limit, chain stop, R8 note up and down).
