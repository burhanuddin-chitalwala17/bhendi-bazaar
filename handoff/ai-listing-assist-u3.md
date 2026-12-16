# Handoff — ai-listing-assist U3 (the questions service and its route)

- **Written:** 2026-12-16, by chain B's U3 session on branch `ai-listing-port`.
- **State:** done. Built, gated, reviewed in a fresh context with its findings fixed, pushed, and merged into the
  feature branch `ccr-4b1a676a-hyk21k`. Chain B ends here; chain A's assist U4 takes it from the feature branch.
  No model is called.

## Files
- `server/listing/listing-questions.types.ts`: `ListingQuestion`, `ListingQuestionsDTO { questions, noType }`,
  `QUESTION_STEP` (every fact and measure is on Details), `MEASURE_ANSWER`.
- `server/listing/listing-questions.ts` (pure): `marketplaceAsks(verdicts)` (enabled marketplaces' `missingFact`
  problems only) and `rankQuestions` (store's required measures through `filterQuestions`, answered dropped, one card
  per key, ranked store → marketplace count → type order).
- `server/listing/listing-questions.service.ts`: `listingQuestionsService.forProduct(orgId, productId)`. Reads the
  product through `productService.marketplaceFacts` (null → `NotFoundError`), readiness through `forProduct` on the
  saved answers, permitted answers through `listingValueRepository.byLists`.
- Route `GET /api/org/[orgId]/products/[id]/questions`, classified `{ core: FREE }` in `feature-registry.ts`.
- `docs/contracts/listing.md` "What buyers will still ask"; decisions Q40, Q41.
- Tests: `tests/unit/listing-questions.test.ts`, `tests/integration/listing-questions.test.ts`.

## Seams later units build on
- **The no-type branch, unplaced (owner).** No unit's file list names this service for it (decisions Q40); U4 is the
  first unit with `saleMinimum`, listing-chat D2 the next to extend the service. `forProduct` returns `{ questions: [],
  noType: true }` when the product has no type (decisions Q40). Once `saleMinimum` exists, add the minimum's
  open items there (W4 Partial: "Category · What it is", "Packed weight · Price & stock"). That needs a question
  shape for a non-fact item (a form field and its step); listing-chat D2 later adds `section` (`MINIMUM`, …), so
  shape it with that in mind. On a draft, `Product.categoryId` becomes nullable, so a no-category draft also lands here.
- **U5:** `SuggestionResultDTO`'s three questions are `(await listingQuestionsService.forProduct(...)).questions.slice(0, 3)`;
  the admin twin `GET /api/admin/products/[id]/questions` calls the same service with the product's own org.
- **U6:** `assistApiClient` calls the route; `useListingQuestions` shows three and "+{n} more on Review".
  `route-reachability` passes today only by accident: `productsApiClient.ts`'s `/api/org/*/products/bulk-edit/*`
  matches `[id]/questions` segment by segment. U6's client is its real caller.
- `module-boundaries.test.ts` is unchanged: `listing-questions.service` is already public through `ALWAYS_PUBLIC`
  (`.service`), so the TRD's surface line would be redundant.

## Surprises
- D14 names readiness's unsaved path; a GET has no unsaved input, and re-filling saved answers would apply today's
  family and shop defaults the product does not hold, so it reads the saved path (Q41).
- Facts in the vocabulary take one answer each, so there is no `many` flag (Q41).
- `Product.categoryId` is still required on this branch; the integration test's "no type" product uses a category
  with no type.

## Verify
`npm run gate`; `DATABASE_URL=postgres://postgres:postgres@localhost:5432/bhendi_bazaar_ci npx vitest run
tests/integration/listing-questions.test.ts` (migrations applied first).
