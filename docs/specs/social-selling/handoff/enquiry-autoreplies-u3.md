# enquiry-autoreplies U3: the tab, Try it, buttons, starter questions

- **Status:** done
- **Commit:** `enquiry-autoreplies unit 3: tab, Try it, buttons [CONTRACT] [MIGRATION]` (this file's commit)
- **Verified:** 2026-12-01

## What changed
- **Buttons (Q6, Q9, D7):** migration `20261201150000_autoreply_buttons` adds `Message.buttons` (JSON, nullable).
  `sendAutomatic({ …, buttons })` keeps them on the row (`replyButtons` in `inbox-send.types.ts`); `deliver` hands them on
  as `OutgoingMessage.buttons` (`ReplyButton { payload, title }`). Instagram draws them as quick replies (13, titles cut to
  20; `meta-limits.ts`). The greeting goes with every answerable question and always "Talk to the shop"
  (`greetingButtons` in `auto-reply-answers.ts`). Answers and the handover carry none.
- **Starter questions (R8, A5, Q11):** `ConversationSource.setStarterQuestions?` (Instagram: `/me/messenger_profile`
  ice breakers, 4; empty deletes them), `conversationSources.setStarterQuestions(orgId, items)`. Every save enqueues
  `automations.starter-questions` `{ orgId }`; its run reads the settings (`pushStarterQuestions`): picked ∩ answerable,
  none while off or without Social selling. A tap arrives as a postback payload `AR:Q:<id>` and is answered at once.
- **Tab (ux.md):** `/org/[orgId]/inbox/settings?tab=auto-replies` (`ROUTES.org.inboxSettings(orgId, "auto-replies")`),
  `src/components/inbox/auto-replies-tab.tsx` with `useAutoReplies`, `autoRepliesApiClient`, `auto-replies-copy.ts`,
  `auto-reply-bubble.tsx`; DAL `src/data-access-layer/org/auto-replies.dal.ts`. `autoReplyService.tab` reads every
  answer live with its source, the hours line, the away preview, the week's figures (`inboxRead.automaticReplyCounts`).
  Wait and pause chips save to Messaging settings (`saveTiming`).
- **Try it (D8):** `try-it-sheet.tsx` + `useTryIt`; `autoReplyService.tryIt` runs `decide` as if on; sends nothing.
- **Routes:** `GET`/`PATCH /api/org/[orgId]/inbox/auto-replies`, `PATCH …/timing`, `POST …/try` (Social selling),
  schemas in `src/lib/validation/schemas/auto-replies.schema.ts`.
- decisions: Q9 implemented; Q6 stays decided until WhatsApp's half (Q14); Q11 (job in automations, read at run), Q12 (pause chips 1/2/12 h), Q13 (sources and
  states the store cannot back), Q14 (WhatsApp's ≤3 buttons or a list is its source's job), Q15 (parked: re-set
  starter questions on Instagram connect, a Shop details change, a plan change).

## Seams for the next units
- **WhatsApp source** (whichever unit builds it): draw `OutgoingMessage.buttons` as up to three reply buttons, more as a
  list "See all questions" (Q14); it has no starter questions, so leave `setStarterQuestions` out.
- **comment-automations U3 / product-answers U3:** the tab's parts list is `auto-replies-tab.tsx`; product answers and
  comments on any post (ux journey 7) are their own switches, not drawn yet.
- Connecting Instagram after the shop picked starter questions sets nothing until the next save; a connect hook that
  enqueues `automations.starter-questions` would close it.

## Review (fresh context) and what changed for it
- Fixed: two overlapping starter-question runs could leave the older list (a run now sets again when the version moved
  under it); two quick edits in the tab read as a conflict (saves now queue, each at the last answered version); the
  greeting's draft outlived a stale reload; the week counted cancelled and failed replies; a pick that lost its answer
  blocked the four; duplicate picks; Q6 marked implemented too early; loading skeleton with the switch drawn.
- Not fixed: `saveTiming` writes Messaging settings' advanced fields without a version (the campaigns service has none).
- Parked as Q15: re-setting starter questions on connect, Shop details and plan changes.

## Surprises
- `botPauseHours` is whole hours (1–72), so ux's "30 min" chip cannot exist (Q12).
- No Messaging settings page exists, so "Edit in Messaging" has nowhere to go (Q13).

## Acceptance
- A1 buttons, A5: `tests/integration/enquiry-autoreplies.test.ts` "buttons, starter questions, the tab and Try it (unit 3)";
  request shapes in `tests/unit/instagram-inbox-source.test.ts`; the state matrix in `tests/unit/auto-replies-tab.test.tsx`.

## How to verify
- `npx vitest run tests/unit/auto-reply-answers.test.ts tests/unit/instagram-inbox-source.test.ts tests/unit/auto-replies-tab.test.tsx`
- Integration (local db): `tests/integration/enquiry-autoreplies.test.ts`
- On a phone with Social selling: Inbox → ⚙ → Auto-replies; Turn on; Try it, type "hi", tap a button.
