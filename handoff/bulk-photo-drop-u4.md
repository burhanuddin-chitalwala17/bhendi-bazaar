# Handoff — bulk-photo-drop U4 (done; the API answers across products)

- **Written:** 2026-12-19, by the lane 3 build session (resumed after a pause; the four wip commits were reviewed, verified and completed)
- **Branch:** `ai-listing-lane3` (parallel lane; local build mode: committed, never pushed). U5 (UI) is ready to start.
- **TRD:** D7-D9, D11 (Delivery item 4) [CONTRACT]. Closes A6-A8, A13 server side, R14. Decisions Q9, Q10, Q15, Q16, Q18 `implemented (unit 4)`.
- **No migration.** Expect conflicts in `docs/ARCHITECTURE.md` counts, `Verified` dates and `docs/contracts/listing.md` / `content.md`.

## What U4 did
- **Repository split:** `batch.read.repository.ts` (reads), `batch-answer.repository.ts` (the one writer of `ListingBatchAnswer`: apply record,
  skip, `claimUndo` under the batch lock, `releaseUndo`); `batch.repository.ts` is under its size pin again.
- **Cards** (`batch-questions.ts`, pure): same fact + kind + permitted answers asked of 2+ products is one card; skips drop a product from a card;
  value cards for price/stock/weight; `lastApply`; `answerFits`; `ownAnswers`/`restoredValue` so a save changes one answer only. `GET current` carries
  `questionCards`, `valueCards`, `lastApply`.
- **Apply / skip / undo** (`answer.service.ts`): one `saveDraft` per product against the `seenVersion` sent; refused ones reported, others change; on-sale
  never written. Undo = the batch's newest apply only, once, per product against the version the apply returned.
- **Other** (`answer-read.service.ts`): `ANSWER_READ` purpose (standard tier, own codec, `WRITING_MODEL_ANSWER_READ`); one match or none.
- **Values** (`values.service.ts`, `price-sense.ts`): price/MRP/weight/stock for a selection; unusual price asks again; never puts on sale.
- **Put on sale** (`sale.service.ts`): each product its own `putOnSale`; counts on sale / missing / failed; `finishIfDone` after.
- **Marker and measures:** `batchService.batchOf` in the Drafts DAL (R14); M4 in `queries/ai-listing-measures.sql`.
- Routes: `answers`, `answers/read` (AI_LISTING), `answers/[answerId]/undo`, `values`, `put-on-sale`; `batchApiClient` has the calls.

## Review fixes
Undo is given back (`releaseUndo`) when the basis cannot be read after the claim; skip `productIds` de-duplicated; two-tap Undo test; M4 minutes asserted; contract text aligned.

## Accepted / deviations
- Apply writes products first and the record after: a crash between leaves no Undo (accepted; one-line gap). `as never` into `saveDraft` and JSON casts on the answer log kept (review 3).
- Selection limit is 20 (SELECTION_MAX); stock needs `locationId` when the shop has several.

## Verify
`npx tsc --noEmit`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/integration/listing-batch-answers.test.ts tests/unit/bulk-answers.test.ts`.
Mutations (all turned red) are in the commit body.
