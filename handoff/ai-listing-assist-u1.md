# Handoff — ai-listing-assist U1 (the writing port) — **not done: the live call is owed**

- **Written:** 2026-12-15, by chain B's U1 session, branch `ai-listing-port`
- **State:** built, gated, reviewed in a fresh context with every finding fixed, and pushed. It is **not done**:
  TRD D3's live call never got an answer. Gemini answered 503 "high demand" for about an hour. Then the free tier's
  **20 requests a day** were spent (the 503s count), and Google said "retry in 20h". U2 was **not started**.

## To finish U1 (a new session, on `ai-listing-port`)
1. Check `[ -n "$WRITING_GEMINI_API_KEY" ]`, then run one realistic call: about 4 synthetic photos and short
   notes, `thinkingLevel: "low"`, the Zod schema without `$schema`, `maxOutputTokens` 3,072. Docs/INTEGRATIONS.md
   ("Gemini API for text") lists exactly what it must settle.
2. Record the answers there and fix the adapter or tests if a shape differs: `usageMetadata` names,
   `additionalProperties` accepted, and whether `maxOutputTokens` caps thinking. If it does not, add a thinking cap
   or raise the reservation in `writing/registry.ts`.
3. Report the call's tokens in and out to the owner, at 2027 prices ($1.50/M in, $7.50/M out, ₹95 to the dollar),
   against the planning estimates: typical ≈$0.014 (5,500 in, 800 out); worst ≈$0.039 (10,600 in, 3,072 out).
4. Mark decisions.md Q15 `implemented (unit 1)`, commit, then start U2 as handoff/ai-listing-assist.md says.

## Files
- `server/content/writing/`: `writing.types.ts`, `registry.ts` (dated price rows), `pricing.ts`,
  `prompts.ts` (`listing_suggest.v1`; notes inside `<shop_notes>`), `contact-stripper.ts`, `reply.ts`, `port.ts`,
  `adapters/{adapter,gemini,index}.ts`.
- `server/content/writing.repository.ts`, the `Writing` table and migration `20261215100000_writing_ledger`.
- `server/catalog/product-text-limits.ts`, which `src/lib/validation/schemas/product.schema.ts` now reads.
- Tests: `tests/unit/writing-*.test.ts` and `tests/integration/writing-port.test.ts`. The
  `generation-vendor-boundary` and `module-boundaries` tests are widened.

## Seams U2 builds on
- `writingPort.prepare(request, at)` runs before any transaction. It reads the photos and the rate, and throws
  `WritingFailure(UNAVAILABLE, "NO_RATE")` when no rate is stored.
- `writingPort.reserve(prepared, tx)` goes inside the guard's transaction, under `lockShop`.
- `writingPort.run(prepared, reserved, signal)` runs outside it. `reserved.created` matters: only the call that made
  the row calls the model.
- Spend sums count `COALESCE(costPaise, reservedPaise)`. `UNKNOWN` rows and unpriceable replies keep a null cost.
- The model list is `DEFAULT_WRITING_MODELS` until U2's `content/ai-settings.ts` names one.

## Surprises
- "seller" is a retired word in source (`tests/unit/vocabulary.test.ts`). Code says "shop", so the prompt's
  marker is `<shop_notes>`.
- Outbound `fetch` must carry `AbortSignal.timeout` or `AbortSignal.any` inside the call
  (`tests/unit/observability.test.ts`).
- A timeout after sending is UNCERTAIN, so the row is `UNKNOWN` (D8), even where D3's sentence says "unavailable".
- The free tier refuses `minimal` thinking for this model. Its daily cap is 20 calls, and failed calls count, so
  the next live check must be one call, not a loop.

## Verify
`npm run gate`, then `DATABASE_URL=postgres://postgres:postgres@localhost:5432/bhendi_bazaar_ci npm run test:integration`.
