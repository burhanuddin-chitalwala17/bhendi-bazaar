# Handoff — ai-listing/bulk-photo-drop

- **Written:** 2026-12-14, by the planning session, once the owner accepted the TRD (ADR-0085)
- **Spec and TRD:** [`docs/specs/ai-listing/bulk-photo-drop/`](../docs/specs/ai-listing/bulk-photo-drop/) — trd.md's Delivery is the source; this copies it
- **Feature branch:** `ccr-4b1a676a-hyk21k` (all planning; the chains merge back into it)
- **Programme order and chains:** [ai-listing.md](ai-listing.md)

> Each unit is one new session: paste its prompt, build only that unit, write
> `handoff/bulk-photo-drop-u<n>.md` at its end, start the next unit, stop (`.claude/skills/bb-build/SKILL.md`).

## Units

### U1 — after ai-listing-assist U7 · [MIGRATION] · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/bulk-photo-drop unit 1` — on branch `ai-listing-build`, reading `handoff/bulk-photo-drop.md` and the previous unit's handoff
- **What:** Batch tables, repository, state machine, one-open rule and create race, version check and full read with its budget, create / current / photos / close routes, the B9 projection, `batchOf` (D1, D6, D10, D12 in part).
- **Files:** `listing/bulk/batch.repository.ts`, `listing/bulk/batch.service.ts`, `listing/bulk/batch.types.ts`, `lib/validation/schemas/listing-batch.schema.ts` (all new), `prisma/schema.prisma`, migration, routes under `src/app/api/org/[orgId]/listing-batches/`, `server/subscriptions/feature-registry.ts`, `tests/integration/db-ops-budget.test.ts`, `tests/unit/module-boundaries.test.ts`, `docs/contracts/listing.md`.

### U2 — after U1 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/bulk-photo-drop unit 2` — on branch `ai-listing-build`, reading `handoff/bulk-photo-drop.md` and the previous unit's handoff
- **What:** Sorting: the Flex tier and its prices, `BULK_GROUP`, the sort job with claim, call and write, the fallback, sort-myself, group edits (D3, D4). Behaviour: the API sorts. Closes A1, A9's sorting half, A4 server side.
- **Files:** `listing/bulk/sort.ts` (new), `server/listing/listing.jobs.ts`, `server/shared/jobs/` (`bulk-sort.job.ts`, new), `content/writing/writing.types.ts`, `content/writing/registry.ts`, `content/writing/prompts.ts`, `content/writing/reply.ts`, `content/writing/adapters/gemini.ts`, the sort, sort-myself and groups routes, `lib/validation/schemas/listing-batch.schema.ts`, `server/subscriptions/feature-registry.ts`, `docs/contracts/content.md`.

### U3 — after U2 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/bulk-photo-drop unit 3` — on branch `ai-listing-build`, reading `handoff/bulk-photo-drop.md` and the previous unit's handoff
- **What:** Making drafts and suggestions: `createDraftIn` and the media `tx` write (with a read moved out, listing-drafts D1), the make and suggest jobs, `BULK_SUGGEST`, priorities, final attempts, closing during `MAKING` (D5, D10). Behaviour: the API makes and writes drafts. Closes A5, A9, A10 server side, H2.
- **Files:** `listing/bulk/make.ts` (new), `server/listing/listing.jobs.ts`, `server/shared/jobs/` (`bulk-make.job.ts`, `bulk-suggest.job.ts`, new), `listing/assist/assist.service.ts`, `server/catalog/product.repository.ts`, `catalog/product-lookup.repository.ts`, `server/catalog/product.service.ts`, `server/listing/product-family.repository.ts`, the make and suggest routes, `server/subscriptions/feature-registry.ts`, `docs/contracts/catalog.md`, `docs/contracts/content.md`.

### U4 — after U3
- **Prompt:** `/bb-build ai-listing/bulk-photo-drop unit 4` — on branch `ai-listing-build`, reading `handoff/bulk-photo-drop.md` and the previous unit's handoff
- **What:** Cross-product cards, apply and undo through `patchDraft`, skips, "Other" through `ANSWER_READ`, values for a selection and price sense, selection Put on sale, measures and the saved query's M4 (D7–D9, D11). Closes A6–A8, A13 server side, R14.
- **Files:** `listing/bulk/batch-questions.ts`, `listing/bulk/price-sense.ts` (new), `listing/bulk/batch.service.ts`, `server/catalog/stock.service.ts`, `content/writing/` purposes, the answers, values and put-on-sale routes, `server/subscriptions/feature-registry.ts`, `listing/product-measure.service.ts`, `queries/ai-listing-measures.sql`, `src/data-access-layer/` (the batch marker).

### U5 — after U4
- **Prompt:** `/bb-build ai-listing/bulk-photo-drop unit 5` — on branch `ai-listing-build`, reading `handoff/bulk-photo-drop.md` and the previous unit's handoff
- **What:** B1–B3 and the photos page: pick, shrink, the offline store, the upload provider, sorting, groups, the header words (D2, D4, D13). Closes A2–A4 on screen.
- **Files:** `app/(org)/org/[orgId]/products/photos/page.tsx` (new), `src/app/(org)/org/[orgId]/layout.tsx`, `lib/offline/batch-store.ts` (new), `components/listing/bulk/` (new: `BatchUploadProvider.tsx`, `BatchScreen.tsx`, `PickPhotos.tsx`, `Sorting.tsx`, `CheckGroups.tsx`, `useBatchUpload.ts`, `useBatch.ts`, `useGroupEdits.ts`, `batchApiClient.ts`, `bulk-copy.ts`), `src/components/product/console/ProductsView.tsx`, `console-copy.ts`, `server/shared/routes.ts`, the admin shop page's bulk link.

### U6 — after U5
- **Prompt:** `/bb-build ai-listing/bulk-photo-drop unit 6` — on branch `ai-listing-build`, reading `handoff/bulk-photo-drop.md` and the previous unit's handoff
- **What:** B4–B9: queue, `QuestionCard`, selection sheets with B7's interim words, close, the Drafts and home line, Back to batch (D6–D10 on screen). Closes A5–A8, A11, A12 on screen.
- **Files:** `components/listing/QuestionCard.tsx`, `components/listing/bulk/` (`Queue.tsx`, `SelectionValueSheet.tsx`, `SelectionSaleSheet.tsx`, `CloseBatchSheet.tsx`, `useBatchAnswers.ts`, `useSelectionValues.ts`, `useSelectionSale.ts`), `src/components/product/console/productsList/`, `src/components/org/home/`, `src/components/shared/forms/product/ProductStepsForm.tsx` (Back to batch).

## After the last unit
Start `ai-listing/listing-chat` U1 on `ai-listing-build`, as [listing-chat.md](listing-chat.md) says, under the three-session limit.
