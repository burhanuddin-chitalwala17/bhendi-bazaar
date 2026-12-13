# product-answers U3: strip and switch

- **Status:** done
- **Commit:** `product-answers unit 3: strip and switch [CONTRACT]` (this file's commit)
- **Verified:** 2026-12-04

## What changed
- **Switch:** `AutoReplyParts.products { enabled? }`, `AutoReplySettingsDTO.productsOn` (on unless off). `decideFor`
  reads no product when off (`productInView` helper): no card, which-one, button tap or count. Auto-replies tab gains
  "Answer product questions" under the greeting.
- **Strip:** `autoReplyService.productStrip(orgId, now)` → `ProductQuestionsStripDTO` (yesterday's India day) or null
  (replies off, products off, or no figures). `ProductQuestionsStrip` sits above the Inbox filters; "need you" links
  to `ROUTES.org.inboxProductQuestions`.
- **"Need you" list:** new page `src/app/(org)/org/[orgId]/inbox/product-questions/page.tsx`; reads
  `productAnswers.needingYou(orgId, day)` (`autoAnswerRepository.notAnsweredOn`, ≤100 chats) and
  `inboxRead.rows(orgId, ids)` (`conversationRepository.inShopAmong`), through `autoRepliesDAL`.
- decisions: Q9 added (own page, not an inbox filter; strip counts questions, list shows chats). ux.md: journey 6,
  strip row, new "Need you" list state matrix; TRD UI line. Contracts: automations, inbox.

## Seams
- Product answers are complete (U1–U3). demand-alerts reads `BackInStockRequest`.

## Surprises / for the owner
- ux.md gained a screen (the "Need you" list) and "all answered ✓" copy under Q9 (Claude · reversible): needs the
  owner's look; noted under ux.md's Sign-off.
- The strip's "3 need you" counts questions; the list can show fewer chats.

## Review (fresh context)
- Fixed: count vs chats recorded in Q9; stale ux/TRD lines; sign-off flagged; a tap while off now tested.

## How to verify
- `npx vitest run tests/unit/product-questions-strip.test.tsx tests/unit/auto-replies-tab.test.tsx`
- Integration (local db): `tests/integration/product-answers.test.ts` (A5 strip, Switch off).
- Preview: Inbox → strip above filters (needs a day with product questions); Settings → Auto-replies → switch.
