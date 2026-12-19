# Handoff — listing-chat U1 (the conversation, read path)

- **Done:** 2026-12-19, lane 1, branch `ai-listing-build`. [MIGRATION] [CONTRACT]. Server only.
- **Closes:** D1 (tables, upsert, `recordMessage`), D2 (sections), D11 (switch columns), D12 (GET, switch, admin GET); A1 (one chat), A2 (section order), A8 (ready), A10 (product made in the form), A12/A7 (reading off => English), A13 (team/named lines), A14 (switches survive a removed draft).

## What exists
- Migration `20261224090000_listing_chat`: `ProductChat` (productId unique, cascade), `ChatMessage` (setId unique), `ChatUndo` (table only; U2 writes it), `ProductMeasure.switchesToForm/switchesToChat/switchQuestions`.
- `server/listing/chat/chat.repository.ts` (sole writer of the three tables), `chat.service.ts` (`open`, `page`, `ensure`, `recordMessage`, `switched`), `chat.types.ts` (closed sets, DTOs).
- `listingQuestionsService.forChat` + `QUESTION_SECTION`; each `ListingQuestion` has `section`. Additive edits only.
- `productMeasureRepository.switched`: one atomic jsonb append statement, capped at 50.
- Routes: org GET `…/chat`, POST `…/chat/switch` (both `{ core: FREE }`), admin GET `…/chat`. Schemas in `chat.schema.ts` (page query, switch) only.
- `profileService.namesByIds` for other members' names.

## Seams for U2
- `chatService.recordMessage` never throws, no-ops without a chat or for a seen `setId`; U2 writes `SAVED_SET` with `setId` and fills `ChatUndo` through the repository (add commands there).
- The kind was renamed `SELLER` -> `SHOP` / `SELLER_TEXT` -> `SHOP_TEXT` (vocabulary guard bans "seller"); TRD text still says seller. `SELLER_VOICE` is voice-input's to add.
- `chat.schema.ts` is created here with the two small schemas; U2 adds the sets/undo schemas to it.
- Chat messages are written outside the quiet scope (none of the tables is a draft's own).
- `reading()` uses `assistService.usage` standing for `available`.

## Surprises
- `createManyAndReturn` + `skipDuplicates` is the replay no-op for `setId`; a plain create would throw and be swallowed by `recordMessage`'s catch (the test asserts no log).
- vitest default reporter crashes: use `--reporter=json`.

## Verify
`DATABASE_URL=…/bhendi_bazaar_ci npx vitest run tests/integration/listing-chat.test.ts tests/unit/chat-questions.test.ts tests/unit/chat-schema.test.ts`
