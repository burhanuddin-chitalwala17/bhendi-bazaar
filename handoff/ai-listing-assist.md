# Handoff — ai-listing/ai-listing-assist

- **Written:** 2026-12-14, by the planning session, once the owner accepted the TRD (ADR-0085)
- **Spec and TRD:** [`docs/specs/ai-listing/ai-listing-assist/`](../docs/specs/ai-listing/ai-listing-assist/) — trd.md's Delivery is the source; this copies it
- **Feature branch:** `ccr-4b1a676a-hyk21k` (all planning; the chains merge back into it)
- **Programme order and chains:** [ai-listing.md](ai-listing.md)

> Each unit is one new session: paste its prompt, build only that unit, write
> `handoff/ai-listing-assist-u<n>.md` at its end, start the next unit, stop (`.claude/skills/bb-build/SKILL.md`).

## Before the first unit
Built after listing-drafts (programme Q1). U1–U3 need nothing of it; U4 needs listing-drafts U8 (the draft commands and quiet scope), U5 its U9 (the measure row).

## Units
Two chains meet here ([ai-listing.md](ai-listing.md)). U1–U3 are chain B on `ai-listing-port`,
started at once: U3, its last unit, merges `ai-listing-port` into the feature branch, runs
`npm run gate`, pushes, and starts nothing. U4 continues chain A on `ai-listing-build` after
listing-drafts U11: it first merges the feature branch into `ai-listing-build`; if assist U3 is not
there yet, it stops and says "waiting on ai-listing-assist U3".


### U1 — independent · [MIGRATION]
- **Prompt:** `/bb-build ai-listing/ai-listing-assist unit 1` — on branch `ai-listing-port`, reading `handoff/ai-listing-assist.md` and the previous unit's handoff
- **What:** The writing port: the first live call recorded in INTEGRATIONS, then types, `Writing` ledger and repository, registry and dated prices, pricing, the Gemini text adapter and its contract test, contact stripper, reply parsing with the moved limits, prompt v1 (D1–D7). No behaviour a seller sees.
- **Files:** `content/writing/` (new: `writing.types.ts`, `port.ts`, `registry.ts`, `pricing.ts`, `prompts.ts`, `contact-stripper.ts`, `reply.ts`, `adapters/gemini.ts`), `content/writing.repository.ts` (new), `catalog/product-text-limits.ts` (new), `src/lib/validation/schemas/product.schema.ts`, `prisma/schema.prisma`, migration, `tests/unit/generation-vendor-boundary.test.ts`, `unit/writing-adapter-contract.test.ts` (new), `docs/INTEGRATIONS.md`, `server/content/CLAUDE.md`, `docs/contracts/content.md`.

### U2 — after U1 · [CONTRACT] · [MIGRATION]
- **Prompt:** `/bb-build ai-listing/ai-listing-assist unit 2` — on branch `ai-listing-port`, reading `handoff/ai-listing-assist.md` and the previous unit's handoff
- **What:** Spend guard and its lock, IST windows, settings modules, the AI listing feature and its data migration, image enhancement's two limits under the lock (D9–D11, D13). Closes A11's limits server side, A15, A17.
- **Files:** `content/writing/spend-guard.ts`, `shared/ist-windows.ts`, `content/ai-settings.ts`, `listing/assist-settings.ts` (all new), `server/subscriptions/feature-access.types.ts`, `server/subscriptions/feature-access.service.ts`, migration, `server/content/enhancement.service.ts`, `server/content/enhancement.types.ts`, `src/components/content/enhancementsApiClient.ts`, the improve dialog's copy, `docs/contracts/subscriptions.md`, `docs/contracts/content.md`, `docs/OPERATIONS.md`, `docs/specs/image-enhancement/spec.md`.

### U3 — after U2 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/ai-listing-assist unit 3` — on branch `ai-listing-port`, reading `handoff/ai-listing-assist.md` and the previous unit's handoff
- **What:** The questions service and its route (D14). Behaviour: questions, no model.
- **Files:** `listing/listing-questions.service.ts` (new), the questions route under `src/app/api/org/[orgId]/products/[id]/`, `server/subscriptions/feature-registry.ts`, `tests/unit/module-boundaries.test.ts`, `docs/contracts/listing.md`.

### U4 — after U3 and listing-drafts U8 · [CONTRACT] · [MIGRATION]
- **Prompt:** `/bb-build ai-listing/ai-listing-assist unit 4` — on branch `ai-listing-build`, reading `handoff/ai-listing-assist.md` and the previous unit's handoff
- **What:** Marks and applying: the column, `applySuggestion`, marks as input on both saves, clearing in `patchDraft`, `putOnSale` and `updateProduct` (D15). Closes A3–A5 server side.
- **Files:** `server/catalog/product.repository.ts`, `server/catalog/product.service.ts`, `server/catalog/admin.product.service.ts`, `lib/validation/schemas/product-draft.schema.ts`, `src/lib/validation/schemas/product.schema.ts`, `prisma/schema.prisma`, migration, `docs/contracts/catalog.md`.

### U5 — after U4 and listing-drafts U9 · [CONTRACT] · [MIGRATION]
- **Prompt:** `/bb-build ai-listing/ai-listing-assist unit 5` — on branch `ai-listing-build`, reading `handoff/ai-listing-assist.md` and the previous unit's handoff
- **What:** `AssistAsk`, replay and counts, the suggest and usage routes and the admin twins, the measure fields and outcomes (D12, D16, D17). Behaviour: the API suggests. Closes A6–A8, A10, A12, A14, R16 server side.
- **Files:** `listing/assist/assist.service.ts`, `listing/assist-ask.repository.ts`, `lib/validation/schemas/assist.schema.ts` (all new), `listing/product-measure.service.ts`, `queries/ai-listing-measures.sql`, `prisma/schema.prisma`, migration, `server/subscriptions/feature-registry.ts`, two routes under `src/app/api/org/[orgId]/` and three under `src/app/api/admin/`, `tests/unit/module-boundaries.test.ts`, `tests/unit/file-cohesion.test.ts`, `docs/contracts/listing.md`.

### U6 — after U5
- **Prompt:** `/bb-build ai-listing/ai-listing-assist unit 6` — on branch `ai-listing-build`, reading `handoff/ai-listing-assist.md` and the previous unit's handoff
- **What:** The form: W1–W5, hooks, API clients, copy (UI approach). Closes A3–A6, A8, A10, A11, A13 on screen.
- **Files:** `components/listing/assistApiClient.ts` (new), `components/shared/forms/product/` (new: `AssistPanel.tsx`, `SuggestionOffer.tsx`, `BuyersWillAsk.tsx`, `useSuggest.ts`, `useAssistUsage.ts`, `useListingQuestions.ts`, `useSuggestionMarks.ts`, `assist-copy.ts`), `src/components/shared/forms/product/ProductBasicFields.tsx`, `KeyFeaturesField.tsx`, `CategoryPicker.tsx`, `ProductStepsForm.tsx`, `ProductEditOverview.tsx`, the admin products API client.

### U7 — after U6
- **Prompt:** `/bb-build ai-listing/ai-listing-assist unit 7` — on branch `ai-listing-build`, reading `handoff/ai-listing-assist.md` and the previous unit's handoff
- **What:** Admin row, image enhancement's paused line, the privacy notice, the evaluation script and fixtures folder (W6–W8; A1, A2, A16, A17 on screen).
- **Files:** the admin plan components (`src/components/subscriptions/`), the improve dialog (`src/components/product/improve-dialog.tsx`), the policies page copy, `assist-eval.ts` (new), `fixtures/assist-eval/README.md` (new).

## After the last unit
Start `ai-listing/bulk-photo-drop` U1 on `ai-listing-build`, as [bulk-photo-drop.md](bulk-photo-drop.md) says, under the three-session limit.
