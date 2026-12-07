# social-posts unit 2 — Lettering and its check

- **Status:** done
- **Feature:** `ai-images/social-posts` (TRD D2, R7, A5; Q48 implemented, Q54–Q55 added)
- **Commit:** `social-posts unit 2: lettering read back, regenerated, placed exactly [CONTRACT] [MIGRATION]` on `meta-whatsapp-connector`

## What it does
A post picture may carry words: price, offer ("20% off"), the shop's name, or the shop's own ≤40 characters.
The request sends picks by role (`lettering: [{ role, productId? | text? }]`); the server writes the words from
the live product and records them on `Enhancement.lettering`. The run paints them (`social-lettering.v1`), reads
them back through the text port (`lettering-check`, a model that reads pictures), judges with
`lettering/rules.ts`, regenerates once, then makes a plain `social.v1` picture and composites the exact words.

## Files
- New: `server/content/lettering.service.ts`, `lettering.types.ts`, `lettering/rules.ts`, `lettering/overlay.ts`;
  migration `20261130190000_styled_lettering` (`Enhancement.lettering JSONB`, additive).
- Changed: `styled.service.ts` (quote/request/run), `social-picture.service.ts` (presets gain `lettering` chips),
  `enhancement.types.ts` (DTO `lettering: string[]`), `enhancement.repository.ts`, generation port
  (`generation.types.ts`, `text-generator.ts`, `router.ts`, `registry.ts` `imageTokens`, `model-order.ts`,
  `adapters/gemini.ts` inline images), `prompts.ts`, `catalog/storefront-look.service.ts` (`headingFamily`),
  `enhancement.schema.ts`, the styled quote route, `docs/contracts/content.md`, `server/content/CLAUDE.md`,
  OPERATIONS, `.env.example`, worker env in `ci.yml` and `staging-worker.yml`.
- Tests: `tests/unit/social-lettering.test.ts`, `tests/integration/social-lettering.test.ts`; adapted
  `social-pictures`, `social-picture-presets`, `generation-text-adapter-contract`, three enhancement unit tests.

## Seams for the next unit (social-posts U4)
- `GET` presets (route ships in U4) answers `lettering: LetteringChipDto[]` for the Add words row.
- Quote: `?lettering=<number of picks>`; the request body takes `lettering` picks; "Your words" over 40 is
  refused by the schema with ux.md's "Keep it short: 40 characters."
- `EnhancementDto.lettering` is non-empty for a lettered run: Working shows "Checking the words on your picture…"
  while it runs (there is no separate phase field; Q55).

## Surprises
- A read-back joined without line breaks made "₹1,299" and "20% off" read as "1299" + "20": the matcher keeps
  line breaks as number boundaries.
- /bb-review (fresh context) found six issues, all fixed: words found inside longer words ("Noor" in "Noorjahan"),
  badly grouped prices (₹9,99), long words running off the placed band, a marker pieced together past one strip
  (also fixed in `withBrief`), a refused read-back painted around, control characters in Your words.
- `IMAGE_GEN_MODELS_<PURPOSE>` could not express `lettering-check`; non-alphanumerics now read as `_`.

## Owner
- **The worker host needs a font that draws ₹** (Noto Sans or DejaVu Sans) for the placed words; the shop's
  heading face is used where the host has it (Q54).
- Words on pictures need `IMAGE_GEN_GEMINI_API_KEY` (the default reading model); without it they are refused.

## How to verify
`npx vitest run tests/unit/social-lettering.test.ts` (A5: misprint never returned; regenerate once; placed);
integration `tests/integration/social-lettering.test.ts` against `bhendi_bazaar_ci`.

Full `npm run test:integration` (parallel): 72 failures, all in seven files outside this unit (marketplace-publish,
stock-sync, marketplace-facts, storefront-editor, family-merge, bulk-upload, admin-dashboard-metrics); all 118 pass
run alone. Shared rows between files, as `../build-handoff.md` already notes.
