# Handoff — sale-preview U5 (done; the ready card, preview, "Where it will sell", the can't-tick sheet, Put on sale to the places chosen)

- **Done:** 2026-12-23, lane 3, branch `ai-listing-lane3` (local build mode: committed, never pushed). UI only; no server contract or migration changes beyond the chat DTO's `thumbnail`/`price`.
- **Closes on screen:** A1-A5, A7, A10, A11 (P1-P5; D8, D9). Decisions Q6, Q12 (the side panel from lg came later: Q19, handoff/gap-fixes-e.md) `implemented (unit 5)`. U6 is **not** started.

## What exists
- `components/channel/`: `sell-places-copy.ts` (all words), `sell-places-view.ts` (pure: ticks, "where", first asking, joinFacts), `useSellPlaces` (D1 read, again when the version moves, at most once in 5 s; preview read when given unsaved values),
  `useTickedChannels` (ready = ticked, unticking kept), `SellPlaces.tsx` (P3), `CantTickSheet.tsx` (P4: needs / hub / no category / family / reconnect / feed note; a lock opens today's plan sheet).
- `components/shared/forms/product/`: `ReadyCard.tsx` (P1, shared by the form and the chat), `ReadyPreview.tsx` (P2, a `TaskDialog`: full screen on a phone, centred panel from `md`; from `lg` `PreviewPanel`, the same content, stands instead), `useReadyCard.ts` (rule: no missing items and not on sale),
  `useReviewSale.ts` (composed into `useDraftForm` as `drafting.review`), `useEditPreview.ts` (Preview of a product on sale, nothing saved, unsaved values sent to the preview read), `sell-places-values.ts`.
- Put on sale carries the ticks: `usePutOnSale.tap(channels?)` -> `command(channels)` -> `autosave.putOnSale(price, channels)` -> `ProductsApiClient.putOnSale` (`PutOnSaleRequest`, `channels`). No ticks = body unchanged.
- Form: Review shows the card on top; the footer reads "Put on sale · {where}" while the card shows (team keeps its own label); **Back to preview** after Edit; the Almost-there sheet and the pinned footer are untouched, Put on sale never validates on the device.
- Chat: `ReadyCard` (chat) now wraps the shared card; `useChatScreen` reads the places and holds the ticks; `ChatProductDTO` gained `thumbnail` and `price`; Preview opens the form `?step=review&preview=1`.

## Left for U6 and notes
- U6: On sale now (the success screen is still today's), "Where it's selling" on the product page, home lines, B7 and C8 words. The chat's Answer-now hint for marketplaces is still chat U6's `MarketplaceCard`; the card's own optional hint is the form's.
- The `?preview=1` and the form's "Answer now" (a full navigation to the chat) are the simple forms of the return; the chat itself has no "Back to preview".
- `forms/product/index.tsx` was 25.6 KB (over the 25 KB cap by 0.4 KB before my edit); an old comment was trimmed so the file shrinks.
- The preview's places on a product on sale show ready rows read-only; adding a marketplace later is P7 (U6).

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/unit/sale-preview-ui.test.tsx tests/unit/chat-reading.test.tsx tests/unit/draft-form.test.tsx`
