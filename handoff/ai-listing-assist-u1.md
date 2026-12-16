# Handoff — ai-listing-assist U1 (the writing port)

- **Written:** 2026-12-15, finished 2026-12-16, by chain B's U1 session on branch `ai-listing-port`.
- **State:** done. Built, gated, reviewed in a fresh context with every finding fixed, live-checked, pushed.

## The live call (TRD D3), in docs/INTEGRATIONS.md ("Gemini API for text")
- **gemini-3.8-flash on the free tier is overloaded.** It answers 503, or takes minutes to reply.
- **The free tier allows 20 requests a day per model, and failed requests count.** Make one call, never a loop.
- **gemini-3.5-flash-lite answered in 2–4 seconds,** with the same API. Its replies settled:
  - the reply schema is accepted, `additionalProperties: false` included;
  - the usage names are `promptTokenCount` and `candidatesTokenCount`;
  - `thoughtsTokenCount` is absent when there is no thinking;
  - a photo is 529 tokens at medium resolution.
- **`minimal` thinking is refused (400),** so `low` is sent.
- **Measured cost:** a real product (4 photos, ten categories, no notes) used 2,509 tokens in and 128 out. At the
  2027 rates: ≈₹0.10 on Flash-Lite and ≈₹0.45 on Flash, plus any thinking. The owner has the figures.
- **Still unsettled: whether `maxOutputTokens` caps Flash's thinking.** Settle it on the first Flash reply that
  reports `thoughtsTokenCount`. An overrun logs an error, and spend sums count the settled cost.
- **Production model:** Flash stays the default, as the plan says (programme Q7). Switching to Flash-Lite is the
  owner's decision, and U2's `WRITING_MODEL_<PURPOSE>` setting is where it goes.

## Files
- `server/content/writing/`: `writing.types.ts`, `registry.ts` (dated price rows), `pricing.ts`,
  `prompts.ts` (`listing_suggest.v1`, notes in `<shop_notes>`), `contact-stripper.ts`, `reply.ts`, `port.ts`,
  `adapters/{adapter,gemini,index}.ts`.
- `server/content/writing.repository.ts`, the `Writing` table and migration `20261215100000_writing_ledger`.
- `server/catalog/product-text-limits.ts`, read by `src/lib/validation/schemas/product.schema.ts`.
- Tests: `tests/unit/writing-*.test.ts` and `tests/integration/writing-port.test.ts`. The
  `generation-vendor-boundary` and `module-boundaries` tests are widened.

## Seams U2 builds on
- `writingPort.prepare(request, at)` runs before any transaction. It reads the photos and the rate, and throws
  `WritingFailure(UNAVAILABLE, "NO_RATE")` when no rate is stored.
- `writingPort.reserve(prepared, tx)` goes inside the guard's transaction, after `lockShop`. `reserve` uses the
  `tx` it is given.
- `writingPort.run(prepared, reserved, signal)` runs outside any transaction. Only a reservation with `created`
  true calls the model.
- Spend sums count `COALESCE(costPaise, reservedPaise)`. `UNKNOWN` rows and unpriceable replies keep a null cost.
- `DEFAULT_WRITING_MODELS` in `registry.ts` is what U2's `content/ai-settings.ts` replaces with a setting.

## Surprises
- "seller" is a retired word in source (`tests/unit/vocabulary.test.ts`), so code says "shop".
- An outbound `fetch` must have `AbortSignal.timeout` or `AbortSignal.any` inside the call
  (`tests/unit/observability.test.ts`).
- A timeout after sending is UNCERTAIN, so its row ends `UNKNOWN` (D8), even where D3's sentence says "unavailable".
- The commit hook requires `[CONTRACT]` whenever a schema under `src/lib/validation/schemas/` changes.

## Verify
Run `npm run gate`, then
`DATABASE_URL=postgres://postgres:postgres@localhost:5432/bhendi_bazaar_ci npm run test:integration`.
