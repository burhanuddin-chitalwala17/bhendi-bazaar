# Handoff — voice-input U4 (chat and card boxes, heard numbers, the blocked-microphone sheet, the privacy sentence; the last voice unit)

- **Written:** 2026-12-23, lane 2, branch `ai-listing-lane2`. Local build mode: committed, never pushed. UI only; no migration, no contract change. Early `wip:` commits are squashed into nothing: the history is wip + review-fix commits then the unit commit.
- **State:** done. Closes A4, A5, A8, A11, A12 on screen. Q9, Q18 `implemented (unit 4)`; Q8, Q12 stay `decided` (the refusal words and the 2,000 box shipped in U3/U4 but are Claude-reversible rules, left as decided).
- **Lane note:** docs/ARCHITECTURE counts (538 / 410), `src/components/CLAUDE.md` `Verified`, will conflict on merge.

## What shipped
- `voice/`: `HeardNumbers.tsx` + `useHeardNumbers.ts` + `heard-numbers.ts` (rows from a note's numbers: price, stock, weight; two prices; set-or-each; place for stock; unusual price typed again, keeping the pack count), `AllowMicrophone.tsx` (V5 in `FormDialog`: Chrome, Safari or the general steps; "Still blocked" on a second try; `browserOf` in `voice-recorder.ts`).
- `useVoiceBox` passes `numbers` on, takes the chat's own `refusal` words, exposes the sheet's state; `VoiceBox` renders the sheet in place of U3's one line.
- Form: `AssistPanel` shows the rows under the notes box ONLY; Yes calls `flow.fillField` (price, `stockLocations.N.quantity`, weight in kg, `facts.packQuantity`), the form's own save carries it. `ProductSections` passes places and "Pack of". The team's form is the same component (D7): its notes go to the admin twin (tested).
- Chat: `MessageBox` holds a `VoiceBox` (CHAT), `useChatVoice`; words land in the box, are sent as the shop's message and read by `CHAT_READ`, numbers included; Send says "Send or bin…" while recording and "Shorten…" past 2,000. A card's Other box: `CardVoiceBox` via `QuestionCard`'s new `other.renderBox`, ANSWER note keyed to the question; numbers are not used there.
- Privacy: `voiceNotice` sentence as its own paragraph after the suggestions one (`support-copy.ts`, `store-policies.tsx`).
- `tests/helpers/fake-microphone.ts` (new shared stub; `voice-box.test.tsx` keeps its own copy).

## Not done / for the owner
- "Type it or speak it." in listing-chat's first message (ux.md "Elsewhere") is a server-written sentence in five languages; not added (needs the five-language check). Finding, not shipped.
- The unusual-price sentence says "this kind of product" (the form has no category name at hand in the rows).
- Not covered by a test: a note still being written out when a card changes question (recovered by the phone's store, the same path as U3).

## Only a phone can confirm
Real microphone, the browser's prompt, Chrome and Safari menu wording being current, both audio types, the sheet as a bottom sheet at 390px. Phone width was not viewed (no `.env.local` or sign-in in this worktree).

## Verify
`npx vitest run tests/unit/voice-u4-parts.test.tsx tests/unit/voice-u4-chat.test.tsx tests/unit/heard-numbers.test.ts tests/unit/assist-form.test.tsx tests/unit/assist-admin-notice.test.tsx tests/unit/voice-box.test.tsx`
