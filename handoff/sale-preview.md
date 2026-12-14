# Handoff — ai-listing/sale-preview

- **Written:** 2026-12-14, by the planning session, once the owner accepted the TRD (ADR-0085)
- **Spec and TRD:** [`docs/specs/ai-listing/sale-preview/`](../docs/specs/ai-listing/sale-preview/) — trd.md's Delivery is the source; this copies it
- **Feature branch:** `ccr-4b1a676a-hyk21k` (all planning; the chains merge back into it)
- **Programme order and chains:** [ai-listing.md](ai-listing.md)

> Each unit is one new session: paste its prompt, build only that unit, write
> `handoff/sale-preview-u<n>.md` at its end, start the next unit, stop (`.claude/skills/bb-build/SKILL.md`).

## Before the first unit
Built after listing-chat (programme Q1); it needs listing-drafts U8, bulk-photo-drop U6 and listing-chat U6.

## Units

### U1 — after listing-chat U6 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/sale-preview unit 1` — on branch `ai-listing-build`, reading `handoff/sale-preview.md` and the previous unit's handoff
- **What:** "Where it will sell": the read and its preview, the states, feeds per product, marked count, `keep`, their routes and admin twins (D1).
- **Files:** `channels/sell-places.service.ts`, `lib/validation/schemas/sell-places.schema.ts` (new), `server/channels/platform-listing.service.ts`, `server/listing/channel-readiness.service.ts`, `server/listing/shopfront-feed.service.ts`, the sell-places routes under `src/app/api/org/[orgId]/products/[id]/` and their admin twins under `src/app/api/admin/products/[id]/`, `server/subscriptions/feature-registry.ts`, `tests/unit/module-boundaries.test.ts`, `tests/integration/db-ops-budget.test.ts`, `docs/contracts/channels.md`.

### U2 — after U1 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/sale-preview unit 2` — on branch `ai-listing-build`, reading `handoff/sale-preview.md` and the previous unit's handoff
- **What:** Put on sale with channels and the start-listings job (D2, D3's job). Closes A5, A6 server side, H1, H2, H4–H6.
- **Files:** `server/catalog/product.repository.ts` (`putOnSale`'s enqueue), `server/catalog/product-team.service.ts`, `lib/validation/schemas/put-on-sale.schema.ts` (new), listing-drafts' put-on-sale routes (org and admin), `server/shared/jobs/` (`start-listings.job.ts`, new, and its registration), `server/channels/channels.jobs.ts`, `server/channels/listing-create.service.ts` (`startForSale`), `server/subscriptions/feature-registry.ts`, `docs/contracts/catalog.md`.

### U3 — after U2 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/sale-preview unit 3` — on branch `ai-listing-build`, reading `handoff/sale-preview.md` and the previous unit's handoff
- **What:** `CHOOSE` and `pages_found` in the send path, adding later, the home line's server read (D3's send, D4, D7's server). Closes A8, A12 server side, Q9.
- **Files:** `server/channels/listing-create.service.ts`, `server/channels/platform-listing.repository.ts` (`setCreateMode`, the counts), `server/channels/platform-listing.types.ts`, `server/channels/listing-plan.ts`, `server/channels/listing-problems.service.ts`, `src/data-access-layer/org/home.dal.ts`, the add route, `docs/contracts/channels.md`.

### U4 — after U3 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/sale-preview unit 4` — on branch `ai-listing-build`, reading `handoff/sale-preview.md` and the previous unit's handoff
- **What:** Bulk and chat completed: the bulk preview and channels, the chat's send and refusal card (D5, D6). Closes A9 server side.
- **Files:** `listing/bulk/batch.service.ts`, bulk's put-on-sale and preview routes, listing-chat's sets route, `listing/chat/chat.service.ts`, `server/channels/platform-listing.service.ts`, `server/subscriptions/feature-registry.ts`, `docs/contracts/listing.md`.

### U5 — after U4
- **Prompt:** `/bb-build ai-listing/sale-preview unit 5` — on branch `ai-listing-build`, reading `handoff/sale-preview.md` and the previous unit's handoff
- **What:** The ready card, preview, "Where it will sell", the can't-tick sheet and Put on sale to the places chosen (P1–P5; D8, D9). Closes A1–A5, A7, A10, A11 on screen.
- **Files:** `components/channel/sellPlacesApiClient.ts`, `components/channel/sell-places-copy.ts`, `components/channel/SellPlaces.tsx`, `components/channel/useSellPlaces.ts`, `components/channel/useTickedChannels.ts`, `components/shared/forms/product/ReadyCard.tsx`, `components/shared/forms/product/useReadyCard.ts` (all new), `src/components/shared/forms/product/ProductStepsForm.tsx`, `src/components/shared/forms/product/ProductEditOverview.tsx`, `src/components/product/console/productsApiClient.ts`, the chat's C7.

### U6 — after U5
- **Prompt:** `/bb-build ai-listing/sale-preview unit 6` — on branch `ai-listing-build`, reading `handoff/sale-preview.md` and the previous unit's handoff
- **What:** On sale now, "Where it's selling" on the product page, the home lines, B7's and C8's restored words (P6–P8; D5–D7 on screen). Closes A6, A8, A9, A12 on screen.
- **Files:** the form's success screen, the product page's marketplaces block, `src/data-access-layer/platform-listing.dal.ts`, `src/components/channel/listing-copy.ts`, `src/components/channel/platform-listing-copy.ts`, `src/components/org/home/attention-lines.ts`, `src/components/org/home/home-copy.ts`, `components/listing/bulk/SelectionSaleSheet.tsx`, `components/listing/bulk/bulk-copy.ts`, `components/listing/chat/chat-copy.ts`, the bulk and chat ux.md "Changes after sign-off" sections retired.

## After the last unit
Start `ai-listing/voice-input` U1 on `ai-listing-build`, as [voice-input.md](voice-input.md) says, under the three-session limit.
