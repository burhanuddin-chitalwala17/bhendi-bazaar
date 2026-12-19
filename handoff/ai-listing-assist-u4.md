# Handoff — ai-listing-assist U4 (marks and applying)

- **Written:** 2026-12-19, by the lane 2 build session on `ai-listing-lane2` (from `ai-listing-build` at 169f6c11). Local build mode: committed, never pushed.
- **State:** done, reviewed in a fresh context, findings fixed. U5 and U6 not started. Decisions: Q42 (implemented, unit 4).
- **Lane note:** lane 2 had its own Postgres on port 5433; its migration is `20261220090000_product_suggestion_marks`. Expect merge conflicts in `schema.prisma`, `docs/ARCHITECTURE.md` counts and Verified dates.

## Files
- `Product.suggestionMarks jsonb NOT NULL DEFAULT '{}'` (additive), written only in `product.repository.ts`.
- `server/catalog/suggestion-marks.types.ts` (`SUGGESTION_FIELDS`, `SuggestionMarks`, `SuggestionFill`), `suggestion-marks.ts` (`asMarks`, `nextMarks`, `writtenSuggestionFields`), `suggestion-marks.service.ts` (`checked`: each id must be a DONE/PARTLY_DROPPED `Writing` of this shop and `product:<id>`; a create takes none), `product-suggestion.sql.ts` (the one applying statement).
- `adminProductsRepository.applySuggestion` (quiet scope, one UPDATE .. FROM locked draft, empty-only per field, never names `version`, returns the fields filled); `productService.applySuggestion(orgId, id, writingId, fill)` is what listing's assistant calls.
- `patchDraft` clears the mark of a field it writes unless the same save marks it; `putOnSale` and `updateProduct` empty the map. `PutOnSaleWritten.clearedMarks` carries the held marks out of the repository for U5's outcome counts; `productsService.putOnSale` strips them.
- `content/writing.service.ts` (`settledAmong`) over `writingRepository.settledAmong`, so catalog never reads the ledger's repository.
- Schemas: `suggestionMarksSchema` on draft create/save and on `productEditSchema`/`teamProductEditSchema`. Contract: `docs/contracts/catalog.md`.
- `withAssetIds` moved from `product.repository.ts` into `product-write-shapes.ts` (repository pin and census).

## Seams for U5 and U6
- U5: record the outcome at Put on sale from `adminProductsRepository.putOnSale`'s `clearedMarks`; for a save of a product on sale the marks are `data.suggestionMarks` in `productsService.updateProduct` (checked, then cleared). Call `productService.applySuggestion` from `assist.service.ts` (step D16.4), only for a draft; add `listing -> catalog` and `content` imports to `module-boundaries`/`file-cohesion` there.
- U6/U10: `ProductDraftDTO.suggestionMarks` is NOT built (U10's read); the form sends marks with the field on "Use this".

## Surprises
- Setting `categoryId` through the statement fires `Product_type_follows_category`; it stays quiet (Product only).
- Statements: applying is 1 SELECT-less statement; marks cost one extra `Writing` read per save that carries marks (none otherwise).
- `product-visibility` census needed an entry for `product-suggestion.sql.ts` (2 draft-only reads).

## Verify
`npx vitest run tests/unit/suggestion-marks.test.ts`; `DATABASE_URL=<disposable> npx vitest run tests/integration/suggestion-marks.test.ts` (12 tests).
