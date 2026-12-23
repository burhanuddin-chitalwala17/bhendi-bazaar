# Handoff — listing-chat U5 (cards; UI)

- **Done:** 2026-12-21, lane 3, branch `ai-listing-lane3` (four `wip:` commits from a build that died on a network error, then a resumed, reviewed one). No server migration; the offline database is client side (IndexedDB v4). No contract change.
- **Closes:** C2-C4, C9 and C10 Stale on screen; A1-A4, A15 (and A9's picks-saved half). Decisions Q1, Q10, Q12, Q14 `implemented (unit 5)`.

## What exists
- `components/listing/chat/`: `PhotoSheet` (four slots, notes box, phone-only quality note, "Waiting to upload" offline), `SuggestionCard` (Change inline, Try again, Fill it in myself), `useChatPhotos`, `useChatSuggest` / `SuggestStatus`, `useChatDraft` (the first photo makes the draft; the address is replaced), `MinimumCard` (the sale minimum's items as cards, "I'll write it myself" asks the name with no model call), `AnswerCard` + `useAnswerCard` (the one-product question card: dots, Back, Skip/Next, review list, Save answers), `useQuestionWalk`, `useCardPicks`, `useCardRead` (the card's own "Other" box), `useChatSets` (one line that sends sets in order, `setChat` seam, Undo, conflict/stale/terminal handling), `SetNotices`, `ChatCards`, `chat-walk.ts`, `chat-conflict.ts`, `chat-photos.ts`.
- `lib/offline/draft-store.ts`: `chatPicks` and `chatSets` tables; `offline-db.ts` v4 with `upgradeOfflineDb` (makes only the tables a device lacks).
- `QuestionCard`: one-product mode (`lead`, `dots`, `nav` Back and Skip/Next, `other.confirm`, `other.accept`, slow read line). Across-products mode and its tests are untouched and green.
- Pages pass `categories` and `orgCode` read by `chatCardInputs` (in `data-access-layer/admin/chat.dal.ts`, re-exported by the org DAL, so the admin page imports no org DAL: portal-boundary).

## Behaviour to know
- Every read try sends a fresh `askId`; Yes names it in `sources` on the set, so the server can call the answer the assistant's. "No, ask again" takes nothing.
- Picks are held on the phone (Q14); Switch to form sends them first, then opens the form.
- A set sent with no connection shows "Not sent yet" and goes in order on reconnect or the next visit.

## Left for U6
- The message box and the typed read anywhere in the chat (`useChatRead`), the numbers card, Same as…, ready and marketplaces, the five-language sentences. The card's own "Other" box is in; it is not the message box. Voice boxes are voice U4.
- The first-message `FIRST` is still rendered locally until the draft exists.

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/unit/chat-cards.test.tsx tests/unit/chat-store.test.ts tests/unit/chat-frame.test.tsx`; `npx tsc --noEmit -p .`.
