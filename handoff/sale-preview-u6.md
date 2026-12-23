# Handoff — sale-preview U6 (done; On sale now, Where it's selling, home lines, B7 and C8 words; the last sale-preview unit)

- **Done:** 2026-12-23, lane 3, branch `ai-listing-lane3` (local build mode: committed, never pushed). UI only; one DTO field (`ChatSetInput.sendTo`, `ChatSendResultDTO`) typed on the device side.
- **Closes on screen:** A6, A8, A9, A12 (P6-P8; D5-D7). Decisions Q2, Q8, Q10, Q11, Q15, Q16 `implemented (unit 6)`; listing-chat Q17 and bulk Q18 `implemented (sale-preview unit 6)`. Q1 stays `decided` (no live side panel from lg).

## What exists
- `SaleDone.tsx` (the form's success screen, P6): photo, name, price, zero-stock line (Q41/42 kept), link with Share on WhatsApp and Copy link, "Where it's selling" (store On sale; each started marketplace Pending then its status words; dropped ones "Not sent to ..."; Choose; Fix it in chat), Add another product / Copy this one / Back to products. Reads `sell-places` and asks again every 15 s until terminal (not in a hidden tab).
- `WhereSelling.tsx` + `AddMarketplace.tsx` + `where-selling-copy.ts` (P7) replace "On marketplaces" on the product page; the linked-listing rows sit inside it (`ProductMarketplaces bare`). `platformListingDAL.whereSelling` reads places and refusals, failing alone.
- Home (P8): per-marketplace "{n} Amazon listing needs a fix" and "{n} products: choose their Amazon page" from `attention.listingStarts`.
- B7: `SelectionSaleSheet` reads `salePreview` on open, one ticked row per marketplace ("Amazon · {n} products"), a lock row "needs the Channels plan", sends `channels`, retry carries the same channels, restored words. B7/C8 interim sections retired from both ux.md files.
- C8: `useMarketSend` + `MarketplaceCard`: `sendTo` on the answers set for the first sendable marketplace asking, **Save and send to {marketplace}**, "Saved. Sending to ..." / "couldn't be reached" lines, "Sending…" past 3 s, refusal read only after a started send, **Answer** (walk to the fact) or **Open its listing**.

## Not done / for the owner
- Admin add route takes no `reason` (ask the owner). "Answer in chat" links exist on the can't-tick sheet and P7.
- Refusal in chat is read only after a send, not on opening the chat (review item): arriving from "Fix it in chat" shows no card yet. Success screen shows status, not "Amazon says: {reason}". Home choose-page line opens the marketplace's Listings. Unused signed-off copy keys (`fixAndResend`, `showMore`, `checking`) wait for a later pass.
- Phone width: not viewed (no .env.local/auth in the worktree); behaviour covered by jsdom tests only.

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/unit/sale-preview-after.test.tsx tests/unit/chat-reading.test.tsx tests/unit/bulk-queue-screen.test.tsx tests/unit/home-attention.test.ts`
