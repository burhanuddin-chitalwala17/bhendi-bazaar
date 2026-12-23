# Handoff — listing-chat U3 (reading; server only)

- **Done:** 2026-12-20, lane 1, branch `ai-listing-build`. [CONTRACT], no migration. Server only.
- **Closes:** D4 (the read, its input cap, reply parsing, replay), D8's language; A4, A5 reading, A7 language, A11, A12 server side. Decisions Q4, Q11, Q15 (language part) `implemented (unit 3)`.

## What exists
- `WRITING_PURPOSE.CHAT_READ` (`chat_read`): standard tier, 512 output tokens, `keyedByCaller`, codec, prompt `chat_read.v1`, `WRITING_MODEL_CHAT_READ`, `writingPort.runChatRead`, `inputTokensOf`. `WritingRequest.input.chat` (open question, others, fields) and `idempotencyKey` (honoured only for a `keyedByCaller` purpose).
- `parseChatReadReply` (reply.ts): per field against the asked sets; anything outside becomes `NONE`; `perSet` kept from 2 and beside a price/MRP; one number per kind; field text contact-stripped. Stored shape is exactly what `chat-origin.ts` reads: `chat-origin.ts` was NOT changed.
- `server/listing/chat/chat-read.ts` (`chatReadService.read`), `chat-read-input.ts` (choices only, 20 questions, 40 answers, trimmed to 4,000 tokens: other questions first, then the open card's answers).
- Route `POST …/chat/read` (`{ feature: AI_LISTING }`), `chatReadSchema`, `chatApiClient.read`, `ChatReadResult`; `chatRepository.setLanguage`; `FROM_SPEND` exported from assist.service.

## Behaviour to know
- The typed words are recorded as `SHOP_TEXT` (setId `read:{product}:{askId}`) before the model is asked, so a limit or failure keeps them (Q11). A replayed ask writes nothing new. Off topic writes the `offTopic` sentence once.
- A read takes only the money guard (`SHOP_MONEY`, `LISTING_MONTH`, `CEILING`, `PLATFORM_OFF`), never the product counts. Provider failure is 503 `READ_FAILED`.
- A failed (non-DONE) row under an ask id is not replayed as usable: the same askId after a failure hits the existing row and gets 503 again, so U6's device should send a fresh `askId` per attempt.
- Language is set on every read whose reply parsed; the chat GET already reports English while reading is paused.

## For U4/U6
- U6 `useChatRead` calls `chatApiClient.read` with a fresh `askId` per try, shows `answers[].label` back, and sends the same `askId` in `sources` on Save.
- Number amounts are returned as numbers in rupees / grams / kg as said (`unit`); the numbers card converts, nothing is saved by the read.

## Verify
`npx vitest run tests/unit/chat-read.test.ts`; `DATABASE_URL=postgresql://burhanuddin.c@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/listing-chat-read.test.ts tests/integration/listing-chat-sets.test.ts tests/integration/listing-chat.test.ts`.
