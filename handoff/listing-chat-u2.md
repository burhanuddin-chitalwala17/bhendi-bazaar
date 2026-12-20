# Handoff — listing-chat U2 (sets, undo, copy, numbers; server only)

- **Done:** 2026-12-20, lane 1, branch `ai-listing-build`. [CONTRACT], no migration. Server only.
- **Closes:** D3 (sets, replay, server-decided origins, conflicts), D5 (assistant/copy origins), D6 (copy preview, Copy answers), D7 (numbers set: stock compare-and-set, pack fact, price sense), D9 (team author, `SUGGESTION`, `PUT_ON_SALE`); A3, A5 saving, A6, A13, A15 server side. Decisions Q3, Q16, Q18 `implemented (unit 2)`.

## What exists
- `server/listing/chat/chat-set.service.ts`: `save` (ANSWERS / NUMBERS / COPY), `undo`, `copyPreview`; `chat-origin.ts` (what a stored read must hold for `assistant`), `chat-undo.ts` (record what a set replaces; build the putting-back change), `chat-record.service.ts` (`recordMessage`, split out so catalog can call it without a cycle).
- Catalog: `productChangeService.changeBasis` + `saveChange` (draft -> `saveDraft`, on sale -> `updateProduct`; `server/catalog/product-change.types.ts`); `answerOrigins` is a server-only argument of `saveDraft`/`updateProduct`/`draftWrite`/`fillListing`/`fillFacts`/`takeOwnership`; `productTeamService.audited` audits a team change on a product on sale.
- `ORIGIN` gains `assistant`, `copy`; `isOwnOrigin`, `ownValues`. `chatRepository`: `messageBySetId`, `undoOf`, `replaceUndo`, `claimUndo`.
- Routes (all `{ core: FREE }`): org `sets`, `undo`, `copy-preview`; admin twins (team author, `reason`). `chatApiClient`/`adminChatApiClient` have the calls. `writingService.usableReplyByKey` for the origin check.
- `assistService.suggest` takes an optional `actor` and writes the `SUGGESTION` line; `putOnSale` writes `PUT_ON_SALE`.

## Shared-code edits (bulk-photo-drop's files, additive)
`bulk/batch-questions.ts` (`ownAnswers`, `restoredValue` use `isOwnOrigin`, so assistant/copy answers are kept when a batch saves one answer) and `fill-facts.ts` (optional `origins` arg). Behaviour unchanged for existing origins.

## For U3 (reading)
- `chat-origin.ts` assumes the `CHAT_READ` reply shape `{ intent: "ANSWER", fact, answers[] }` and `{ intent: "NUMBERS", perSet: { count } }`, stored under idempotency key `chat:{productId}:{askId}` (`readKey`). If U3's parser differs, change `readHoldsAnswer`/`readHoldsPack` only.
- The read's `OFF_TOPIC` sentence and language writes are U3's; the chat sentence keys are unchanged.

## Notes / accepted
- Undo is refused (409, `CHAT_MESSAGE.UNDO_REFUSED`) if the id is not the held one, the version is not the one the set returned, or a stock row moved; the save's compare-and-set is what catches a change in between.
- The message and undo record are written after the commit: a failure leaves a saved set with no Undo (`undoAvailable: false`). Undo's own message line is `UNDONE_SET`.
- A team set on a product on sale is audited with its reason; on a draft it is not (as the team's draft save).
- Review fixes: blank name/description refused by the schema; undo claimed first and given back on refusal; `replaceUndo` never lets an older version replace a newer; a concurrent identical set is answered as a replay; team sets on drafts are audited too; `usableReplyByKey` filters on purpose.
- Accepted: undoing an on-sale price change writes the MRP the form showed (a missing MRP becomes the price), because the form's two-figure save cannot express "none"; a numbers set on sale clears pending suggestion marks like any whole-form save; `fields.categoryId` with `answers` in one set validates answers against the old type.
- Not done here (U6, device): per-piece display, "Same as…" picker, offline queue.

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/listing-chat-sets.test.ts tests/integration/listing-chat.test.ts tests/integration/assist-ask.test.ts tests/integration/db-ops-budget.test.ts tests/unit/chat-schema.test.ts tests/unit/chat-origin-undo.test.ts`
