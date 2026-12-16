# Handoff — ai-listing-assist U2 (spend guard, settings, the AI listing feature)

- **Written:** 2026-12-16, by chain B's U2 session on branch `ai-listing-port`.
- **State:** done. Built, gated, reviewed in a fresh context with its findings fixed, pushed. Closes A11's limits
  server side, A15, A17 server side. No live Gemini call was made.

## Files
- `server/shared/ist-windows.ts` (day and month in India, as instants; `istMonthName`), `server/shared/env-settings.ts`
  (`readSettings`, `intSetting`, `switchSetting`: a declared, bounded list read from the environment).
- `server/content/ai-settings.ts`: `AI_LISTING_ENABLED`, `WRITING_MODEL_<PURPOSE>` (comma list of any
  `writing/registry.ts` id; the port now reads it instead of `DEFAULT_WRITING_MODELS`), `LISTING_MONTHLY_PAISE`,
  `IMAGE_MONTHLY_PAISE`, `AI_CEILING_PAISE`, `SHOP_MONTHLY_PAISE`.
- `server/listing/assist-settings.ts`: `SHOP_DAILY_PRODUCTS`, `SHOP_MONTHLY_PRODUCTS`, `ASKS_PER_PRODUCT`, `NOTES_MAX_CHARS`.
  Both modules are checked at boot by `src/lib/env.ts` (`checkBootEnvironment`): a value out of bounds stops the server.
- `server/content/writing/spend-guard.ts`: `lockShop`, `assertWithin`, `reserve`, `imagesPausedUntil`, `SpendRefused`,
  `SPEND_REFUSAL`. `writing.repository.ts` gained `spendPaise(window, orgId, tx)`; `enhancement.repository.ts`'s
  `sumCostPaise` takes a `tx`.
- `enhancement.service.ts`: `assertPlatformSpend(tx, orgId, now, worstPaise)` inside both insert transactions
  (`request`, and `styled.service.ts` with its quoted worst case); `EnhancementUsage.pausedUntil`;
  `enhancementPausedMessage` in `enhancement.types.ts`, the refusal's words, for U7's usage line to reuse.
- `server/subscriptions/feature-access.types.ts`/`.service.ts`: `FEATURE.AI_LISTING`, `aiListing`; copy in
  `subscriptions-copy.ts` (W6's row text and turn-off words from ux.md). Migration `20261216090000_ai_listing_feature`.
- Tests: `tests/unit/ai-limits.test.ts`, `tests/integration/spend-guard.test.ts`, two new cases in
  `tests/integration/feature-access.test.ts`.

## Seams U3–U5 build on
- **Listing (U5) opens the transaction**, calls `lockShop(tx, orgId)` and its counts, then `spendGuard.reserve(tx,
  prepared)` (which locks again: reentrant within one transaction, harmless). Add `writing/spend-guard` to content's
  `PUBLIC_SURFACE` in `tests/unit/module-boundaries.test.ts` when listing first imports it — not done here, as nothing
  outside content imports it yet.
- A refusal throws `SpendRefused { reason, pausedUntil }` and rolls back; U5 records its `AssistAsk` row after the rollback.
- `PLATFORM_OFF` applies only to writing; images ask `IMAGE_MONTH` then `CEILING`; writing asks `SHOP_MONEY`,
  `LISTING_MONTH`, `CEILING`. A limit refuses when already reached or when this call's worst case would pass it.
- `assistSettings()` holds the counts U5 needs; `istDayWindow`/`istMonthWindow` the windows.

## Surprises
- Platform sums in tests are read in March 2031, a month no other suite writes, so parallel suites cannot move them.
- **W7 before a tap is U7's and needs a read the dialog lacks.** The dialog's `usage` comes only from a successful
  POST, and no route returns `enhancementService.usage()`; U7 adds that read (route, API client, hook) and renders
  `pausedUntil` with `enhancementPausedMessage`. A run refused for a limit already shows W7's words today.
- Images ask with their planned cost as the worst case; queued runs count only once recorded (decisions Q39).
- The guard takes `ai-spend:<org>` before payouts' `credit:<org>` in a styled run; keep that order everywhere.
- W6's lead change ("What this shop can use…") is still U7's.

## Verify
`npm run gate`, then `DATABASE_URL=postgres://postgres:postgres@localhost:5432/bhendi_bazaar_ci npm run test:integration`
(apply migrations first with `npx prisma migrate deploy` against that database).
