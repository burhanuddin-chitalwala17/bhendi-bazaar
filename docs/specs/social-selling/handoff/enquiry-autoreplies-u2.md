# enquiry-autoreplies U2: delayed greeting, answers, handover

- **Status:** done
- **Commit:** `enquiry-autoreplies unit 2: greet, answer, hand over [CONTRACT]` (this file's commit)
- **Verified:** 2026-12-01

## What changed
- `auto-reply-answers.ts` (pure): answers from the shop's live settings (`sourcedAnswer`, `answerFor`, `offeredQuestions`),
  shop hours in IST (`openingOf`: open now, or "10 am" / "10 am tomorrow" / "10 am on Monday", null when no day has hours),
  `greetingText` (with the away line), `handoverText`, `languageOf` (Q10). Words in `automations-copy.ts`.
- `auto-reply.service.ts`: `decideFor` narrows `offered` to answerable questions (D4) and returns the settings and sources
  it used; `act` sends: GREET claims `AutoReplyPending` (`skipDuplicates`), enqueues `automations.greet` with
  `startAfter` = Messaging settings' `greetingDelaySeconds`, then `inboxSendService.typing`; ANSWER sends at once;
  HANDOVER `inboxWaiting.markNeedsYou` then the handover line. `greet(payload, now)` is the job's body.
- `auto-reply.job.ts`, `automations.jobs.ts`: the `automations.greet` spec and handler.
- `auto-reply-pending.repository.ts`: `claim`, `holds`, `release`, `clearStale`; a row older than 10 min no longer counts.
- Inbox: `inboxSendService.typing`; channels' `conversationSources.typing` (courtesy, never throws); a member's reply
  pauses for Messaging settings' `botPauseHours` (`BOT_PAUSE_HOURS` removed); `AutomaticReplyContext.personName`.
- decisions: Q2, Q3, Q5 implemented; **Q8** (COD and delivery only from the shop's own wording), **Q9** (buttons move
  to U3), **Q10** (greeting language by script).

## Seams for U3
- **Buttons (Q9, D7):** `OutgoingMessage` and the `Message` row carry text or a picture only. U3 widens the port
  (WhatsApp interactive reply buttons ≤3 or a list; Instagram quick replies) and the greeting's send; payloads are
  `TALK_BUTTON` and `questionButton(id)` in `auto-replies.types.ts`, already parsed by `buttonOf`.
- **The settings tab's sources:** `offeredQuestions` and `sourcedAnswer` say which question has an answer; a null is
  ux's "Add your … to answer this". Return policy → Shop details' promise; Where → its location; How to order → store link.
- **Try it (D8):** `decide` + `answerFor` / `greetingText` / `handoverText` render every reply without sending.
- Starter questions (ice breakers) still unbuilt; `starterQuestions` is stored.

## Surprises
- There is no WhatsApp `ConversationSource` yet: sends on WhatsApp are refused (`platformNotReady`) and dropped by
  `sendOrDrop`; the tests register a fake source.
- An unmatched message right after "hi" is quiet (`greeting_pending`) until the greeting goes, by design.
- The job payload carries `language`, never the buyer's text.
- Race (review): every automatic send passes `unlessPaused`, which the inbox checks under the feed lock a member's
  send takes, so a member's reply landing between the job's read and its send still wins.

## Acceptance
- A1 (typing, delay, away at 11 pm, a member's reply cancels), A2 (COD from the shop's words), A3, A4 (the shop's own
  pause), A6: `tests/integration/enquiry-autoreplies.test.ts` "sending (unit 2)". Buttons in A1 and A5: U3.

## How to verify
- `npx vitest run tests/unit/auto-reply-answers.test.ts tests/unit/auto-reply-rules.test.ts`
- Integration (local db): `tests/integration/enquiry-autoreplies.test.ts`
