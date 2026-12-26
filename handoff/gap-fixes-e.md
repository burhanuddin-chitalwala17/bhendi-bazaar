# Handoff — gap fixes lane E (done; the sale preview is a live side panel from `lg:`, Q19)

- **Done:** 2026-12-26, branch `gaps-e` (local build mode: committed, never pushed). No migration, no new package.
- **What it is:** sale-preview Q1 (decided, never built) is built as Q19. From `lg:` the preview is a panel beside the form (every step, new and edit) and beside the chat; below `lg:` it is the `TaskDialog` exactly as before.

## What exists
- `forms/product/ReadyPreview.tsx`: one `PreviewBody` (note, Edit, buyer view, places) rendered by `ReadyPreview` (dialog, never open from `lg:`) and by `PreviewPanel` (a sticky `aside`, mounted only from `lg:`, no Edit, no primary).
- `useIsDesktopUp` (`hooks/core/useMediaQuery.ts`); `useReviewSale` and `useEditPreview` read the places from `lg:` on any step (`live`); `useChatScreen` reads them for a ready draft or a product on sale.
- `listing/chat/ChatPreviewPanel.tsx` replaces the chat's summary panel once a draft exists (`ChatProductDTO.description` added, the saved text, for the buyer view).
- `useSellPlaces`: one read in flight, a change meanwhile queues one trailing read with the newest values; `settleMs` (0.8 s from `lg:`) waits out typing; the 5 s gap is unchanged.
- The ready card's Preview button and the footer's Back to preview are hidden from `lg:` (the panel is already there); the pinned footer and the Almost-there sheet are unchanged.

## Notes
- A form on a draft refreshes the panel when the draft saves (`version`); a product on sale refreshes it from the on-screen values (debounced).
- The real layout at 1280px (sticky offset under the tab bar, panel height, the three columns) was not seen: no sign-in in the sandbox. Owner live check.
- happy-dom is 1024px wide, so tests choose the form factor by mocking `useIsDesktopUp`.

## Verify
`npx vitest run tests/unit/sale-preview-ui.test.tsx tests/unit/chat-reading.test.tsx tests/unit/chat-cards.test.tsx tests/unit/product-form-steps.test.tsx`
