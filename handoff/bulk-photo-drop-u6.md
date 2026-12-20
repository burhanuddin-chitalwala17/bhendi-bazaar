# Handoff — bulk-photo-drop U6 (done; the LAST bulk unit: the queue, the card, the sheets, the line)

- **Written:** 2026-12-20, by the lane 3 build session. Branch `ai-listing-lane3` (parallel lane; local build mode: committed, never pushed). `wip:` commits precede the unit commit.
- **TRD:** D6-D10 on screen (Delivery item 6). Closes A5-A8, A11, A12 on screen. Decisions Q6, Q14 `implemented (unit 6)`. No migration. Status of spec/TRD NOT flipped, build docs NOT deleted (owner reads the acceptance walk first).
- **Expect conflicts in** `docs/ARCHITECTURE.md` counts, `src/components/CLAUDE.md` Verified (+ one bullet), `docs/contracts/listing.md` Verified, `console-copy.ts`.

## What U6 did
- **`QuestionCard`** (`components/listing/QuestionCard.tsx`, words in `question-copy.ts`): chips for a choice, a box for text/number/measure, yes/no, "Not sure", "Other" (read through a `read` callback, behind `LockedAction` when given a feature), a never-dead Apply. Props: `products` = across-products mode (tick list, here); `dots` = one-product mode for listing-chat (nothing else differs). The caller words the title and the button. Value is controlled (`value`/`onValue`).
- **Queue** (`bulk/Queue.tsx`, `queue-rows.ts` pure row words, `QueueCards.tsx`, `AcrossCard.tsx`, `ValueCard.tsx`): header, summary, banner for "No suggestion", filters from 8 rows, `ResourceList` rows with ticks (`rowId` anchors added to `ResourceList` for Back to batch), Put ready ones on sale, sticky "Put {n} on sale". `BatchScreen` shows the status until the first draft, then the queue; the batch menu (Close batch) is on every stage.
- **Hooks, one job each:** `useBatchAnswers` (apply, skip, undo, read), `useSelectionValues` (B6 plan, read-back, unusual-price retype, partial), `useSelectionSale` (B7, retry merges outcomes), `useRetrySuggestion` (stable ask id), `useAdoptedVersions` (versions a write returned beat the queue's older read), `active-clock.ts` (take/give with the 900 s cap). `useBatch` now polls 5 s while moving, 30 s idle, reads in full on returning to the tab, and reports `gone` (finished) for B4 Empty.
- **Sheets** (`FormDialog`): `SelectionValueSheet` (B6), `SelectionSaleSheet` (B7, interim words: Bhendi-Bazaar.Com only), `CloseBatchSheet` (B8).
- **B9:** `BatchLine` on the Drafts tab (`?shelf=drafts` read of `batchDAL.line`), a "batch" line in Home's Needs you now (`attentionLines` takes the line), "from batch of {d MMM}" under a draft's name in the Drafts rows.
- **Back to batch:** the row link is `…/edit?from=batch&row={id}`; the edit page matches `from` to a constant (`backFromBatch`, never a path), shows "Back to batch" at `?row=`, or "Back to products" once the batch is gone. `ProductEditContainer` gained `backLabel`.
- **U5 leftovers closed:** (1) B3 `lg:` drag (draggable photos, drop on a group or Not sure); (2) B3 Empty "Choose photos" now opens the B8 confirm; (3) an empty groups list is now saved (schema `.min(1)` dropped; Make drafts still refuses "no products to make"; integration-tested); unused copy keys removed; `BatchPhotoDTO.ref` and `BatchProductSummary.price` in `docs/contracts/listing.md`; `SHOP_MONTH` now words as "this month" in `pauseReasonWords`. Left: "Try again" on a failed Sort-myself has no button; an org with no `code`.
- **Server touch (small):** `BatchProductSummary.price` (paise) so a row can show a confirmed price (A7).

## Deviations
- B6 "Each its own" shows one list of products with a box each, then one confirmation sheet listing each amount (not one sheet per product).
- Stock with several places asks "Where are they kept?" inside the card (a Select), not as a separate first step.
- B5 "Other" and the stock/price cards are not shown as locked when AI listing is off beyond `LockedAction` on "Other".
- Row "Open" is the whole row link; there is no separate Open button.
- Phone width: NOT viewed in a browser (the worktree has no `.env.local` and no auth session); jsdom tests only.
- Known unrelated failures at the base commit: file-size, no-money-fallback, product-visibility (listing-chat wip), `listing-batch-sort` "guard refuses the fallback".

## Verify
`npx tsc --noEmit -p .`; `npx vitest run tests/unit/bulk-queue-screen.test.tsx tests/unit/bulk-photos-screen.test.tsx tests/unit/bulk-groups-drag.test.tsx tests/unit/bulk-sort.test.ts`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/integration/listing-batch*.test.ts`. Mutations are in the commit body.
