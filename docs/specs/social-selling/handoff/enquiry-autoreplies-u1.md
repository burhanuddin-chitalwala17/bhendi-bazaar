# enquiry-autoreplies U1: settings, `decide`, sink

- **Status:** done
- **Commit:** `enquiry-autoreplies unit 1: settings, decide, sink [CONTRACT] [MIGRATION]` (this file's commit)
- **Verified:** 2026-12-01

## What changed
- Migration `20261201120000_enquiry_autoreplies`: `AutoReplySettings` (orgId PK, enabled, greetingEn/Hi nullable =
  pre-filled, `parts` JSON, `starterQuestions` ≤ 4 by CHECK, version) and `AutoReplyPending` (conversationId PK, orgId,
  dueAt, version). **Q7:** the delay and the bot pause are **not** columns here; they are Messaging settings'
  `greetingDelaySeconds` and `botPauseHours` (whatsapp-sending put them there first, parent Q112).
- `auto-replies.types.ts`: `QUESTION` (matched in order COD, RETURNS, DELIVERY, WHERE, HOW_TO_ORDER), `AutoDecision`,
  the reasons, button payloads (`AR:TALK`, `AR:Q:<id>`), `MAX_AUTOMATIC_PER_HOUR` (10), `autoReplySettingsChange` (strict
  zod, `version` required: U3's route schema can wrap it).
- `auto-reply-rules.ts` (pure): `DEFAULT_KEYWORDS` (en, Hindi, Hinglish), `matchQuestion` (whole tokens, phrases
  contiguous, comment-automations' `tokensOf`), `buttonOf`, `decide`.
- `auto-reply.service.ts`: `settings` (defaults when no row), `save` (version CAS + audit `AUTO_REPLIES_SAVED`,
  `ConflictError` when stale), `decideFor`, and the `inbound-message` sink (`automations.inbound-message`, order 10).
- Inbox: `inboxRead.forAutomaticReply(orgId, platform, messageId, since)` → `AutomaticReplyContext` (flags and counts,
  never a body); `messageKey` moved to `inbox.types.ts`; `automaticContext` read in `message.repository.ts`.

## Seams for U2
- **`act()` in `auto-reply.service.ts` only logs the decision.** U2 replaces its body: GREET → typing + write
  `AutoReplyPending` + enqueue `automations.greet` with `startAfter`; ANSWER → `sendAutomatic` at once; HANDOVER →
  `markNeedsYou` + the handover line. `autoReplyPendingRepository` only reads (`isPending`) so far: add the writes there.
- **`offered` is every enabled question today.** U2 must narrow it to questions whose source has an answer (D4) before
  anything is sent; the comment in `decideFor` marks the spot.
- Use the conversation id and the fact's `messageId` in each send's `key`, so a drain handing the fact again sends once.
- The inbox's member-reply pause is still the constant `BOT_PAUSE_HOURS` in `inbox-send.service.ts`; Q7 says it should
  read `messagingSettingsService` (`botPauseHours`). Wire it in U2.
- Greeting copy templates (`{name}`, `{shop}`) are in `automations-copy.ts`.

## Surprises
- Two messages in the same instant: "first" breaks the tie by row id, so exactly one is greeted (tested, mutation-checked).
- **Two GREETs are possible** when an older message arrives after a newer one (both look first). Insert
  `AutoReplyPending` with `ON CONFLICT DO NOTHING` on its conversation key and greet only if the insert landed.
- A save's `parts` merges into what is stored (review finding): each question is replaced whole, the rest kept.
- A message whose inbox row is missing is a `PermanentFactError`, as for comments.

## Acceptance
- Decision half of A1, A2, A3, A4, A6 proven (unit table plus integration over stored messages). Sending, the delay,
  typing and the Needs you mark are U2; A5 (ice breakers) is U3.

## How to verify
- `npx vitest run tests/unit/auto-reply-rules.test.ts`
- Integration (local db): `tests/integration/enquiry-autoreplies.test.ts`
