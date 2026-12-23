# Handoff — listing-drafts U1 (done)

- **Written:** 2026-12-14, by the U1 build session
- **Branch:** `ai-listing-build` (chain A)
- **TRD:** [D1](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 1. No behaviour change.

## Files changed
- `server/catalog/product-lookup.repository.ts` (new, 4.7 KB): `productLookupRepository` with
  the 13 reads D1 named: `listCategoriesSoldBy`, `listSkusTaken`, `countWhere`, `listFactsWhere`,
  `namesByIds`, `listWithSku`, `listForMatching`, `compareFacts`, `listLiveSkus`, `listAllSlugs`,
  `listUnlinkedMedia`, `sampleUnlinkedMediaRefs`, `ownersOf`. The bodies are unchanged. The
  `listWithSku` doc comment, which had drifted above `namesByIds`, is back on `listWithSku`.
- `server/catalog/product.repository.ts`: those reads are removed. The file is now 49,491 B, and
  it still holds every `Product` write.
- Callers repointed (all in `server/catalog/`): `admin.category.service.ts`, `product.service.ts`,
  `product-bulk.service.ts`, `bulk/bulk-sheet.service.ts`, `bulk/bulk-product.service.ts`,
  `admin.product.service.ts`, `media-backfill.ts`. Channels needed no change, because it reaches
  these reads through `productService` and `productBulkService`.
- `tests/unit/file-size.test.ts`: the pin for `product.repository.ts` is lowered from 53 to 49 KB,
  and its split line now points at U8.
- `tests/unit/product-visibility.test.ts`: the census is split. `product.repository.ts` drops from
  29 reads to 18. `product-lookup.repository.ts` has 11 reads, and the moved notes went with them.

## Seams for the next units
- **U2–U6:** `product.repository.ts` has a ceiling of 49 KB. A predicate swap fits inside it. If a
  unit would grow the file past that, it must move one more read into
  `product-lookup.repository.ts` in the same commit.
- **U4:** the reads of `product-lookup.repository.ts` belong in the census widening. The
  deliberate ones (`listSkusTaken`, `listAllSlugs`, `listWithSku`, `listForMatching`,
  `compareFacts`, `countWhere`/`listFactsWhere`, `ownersOf`, `namesByIds`) each need a draft
  decision. For example, a sheet row whose SKU matches a draft updates that draft (A13).
- **U8:** moves the console's reads (`getProducts`, `getStats`, `teamEditedSummary`,
  `countDeleteBlockers`, `listCopyOptions`, `getProductById`) into the same file, then lowers the
  pin again.

## Surprises
- `DATABASE_URL` in this container's environment points at the hosted Prisma Postgres. To run
  integration tests, always set it to
  `postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci`.
- `npm run gate` takes longer than 2 minutes. Run it in the background.

## Verify
- `npm run gate` passes: typecheck, unit tests and boundary lint.
- Integration tests run against `bhendi_bazaar_ci`: bulk-upload, bulk-sheet-download,
  bulk-sheet-team, category-type-adoption, channel-import, fact-correction, product-merge,
  product-bulk-actions, setup-requests, media-bulk, media-library, marketplace-facts and
  family-merge. That is 13 files and 130 tests, all passing.
