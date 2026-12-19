# Handoff — ai-listing-assist U5 (the ask, replay and counts, the routes, the outcomes)

- **Written:** 2026-12-19, by the lane 2 build session on `ai-listing-lane2`. Local build mode: committed, never pushed. An earlier session died mid-unit and left a draft; it was committed as two `wip:` commits (75a72510, 2a43e36b), then reviewed, tested and finished here.
- **State:** done, reviewed in a fresh context, findings fixed. U6 not started. Decisions: Q43 (implemented, unit 5). Closes A6-A8, A10, A12, A14, R16 server side.
- **Lane note:** migration `20261220100000_assist_ask` (additive: `AssistAsk`, `ProductMeasure.suggestionOutcomeAt`). Expect merge conflicts in `schema.prisma`, `docs/ARCHITECTURE.md` counts and Verified dates, `docs/CONTRACTS.md`.

## The core bulk U3 calls (`server/listing/assist/assist.service.ts`)
- `assistService.suggest(input)` is `suggestFor(LISTING_SUGGEST, input)`, where `suggestFor(purpose, input)` is module-private. For `BULK_SUGGEST`, export `suggestFor` (or add `assistService.suggestFor`), pass the purpose, and add the purpose's codec; nothing else in it names the form.
- Order inside `suggestFor`: replay a seen `askId` (before any check) -> product + photos through `productService.assistBasis` (the product's own, never the request's) -> feature check -> `writingPort.prepare` -> `admit` (one transaction: `spendGuard.lockShop`, counts, `spendGuard.reserve`, `AssistAsk` insert; a refusal rolls back and is recorded after) -> `writingPort.run(signal)` -> re-read, apply to a draft only -> `AssistAsk.settle`, `productMeasureService.suggested` -> `SuggestionResultDTO`.
- Bulk will want its own counts rule (batch spend); keep `countsAsNew`/`refusalForCounts` (`assist-counts.ts`) as the form's.
- Note the categories are `categoryService.leafPaths()` (new, `category.tree.ts` `leafPaths`).

## Files
- `AssistAsk` + `assist-ask.repository.ts` (the one writer), `assist-counts.ts`, `assist-refusal.ts`, `assist.types.ts` (DTOs, `ASSIST_REFUSAL`, `SUGGESTION_STATUS`), `suggestion-outcome.ts` (pure kept/edited/cleared and `suggestedWith`).
- `productMeasureService.suggested` and `.suggestionOutcome` (+ repository statements; outcome once via `suggestionOutcomeAt IS NULL`).
- Catalog: `productService.assistBasis`, `.ownerOf`, `.factsIncludingDraft` (the questions service now reads a draft too), `productTeamService.shopOf`; `PutOnSaleWritten.current` carries the four fields' values out of the Put on sale transaction; `delete-blockers.ts` split out of `admin.product.service.ts` (size gate).
- Content: `spendGuard.writingStanding` (usage line, no lock), `writingService.repliesOf/ownRow`.
- Routes: org `POST .../products/[id]/suggest`, `GET .../assist/usage` (feature `AI_LISTING`); admin twins `POST /api/admin/products/[id]/suggest`, `GET /api/admin/products/[id]/questions`, `GET /api/admin/orgs/[id]/assist/usage`. `src/components/listing/assistApiClient.ts` (U6 builds on it).
- `queries/ai-listing-measures.sql` gained M6 and M9. Contract in `docs/contracts/listing.md`.

## Deviations
- D8: the signal and 11-second deadline are checked just before the apply statement, not inside it (Q43).
- `AssistAsk` also has `status` and `appliedFields` (D12 lists neither); the outcome needs them (an edit unmarks a field).
- Not built: `assist-eval`, the privacy copy, the plan-row copy (U7); the form (U6).

## Verify
`npx vitest run tests/unit/assist-counts.test.ts tests/unit/suggestion-outcome.test.ts tests/unit/assist-schema.test.ts tests/unit/leaf-paths.test.ts`; `DATABASE_URL=<lane 2 db> npx vitest run tests/integration/assist-ask.test.ts` (28 tests, the provider stubbed).
