# product-answers U2: which-one, back-in-stock, counts

- **Status:** done
- **Commit:** `product-answers unit 2: which-one, back-in-stock, counts [CONTRACT] [MIGRATION]` (this file's commit)
- **Verified:** 2026-12-04

## What changed
- **Migration** `20261204120000_product_answer_requests_counts`: `BackInStockRequest` (audience) and `AutoAnswer`
  (automations). Additive.
- **Automations:** `decide` gains `WHICH_ONE` (a product question with 0 or ≥2 in view and candidates) and
  `BACK_IN_STOCK`; `PRODUCT` gains `tapped`. `buttonOf` reads `AR:P:<id>` / `AR:B:<id>` (plain ids only).
  `product-answer.service.ts`: `whichOne` (the several in view, else recent posts ranked by `rankWhichOne`),
  `whichOneReply`, `requestBackInStock` (the id is checked as the shop's and listed), `count`, `countTap`, `counts`.
  `answer` now returns `{ text, buttons }`: out of stock carries "Notify me when back" (Q7).
  `auto-answer.repository.ts` is the one writer of `AutoAnswer`.
- **Audience:** `recordBackInStockRequest`, `forgetRequests`, `back-in-stock.repository.ts`, an `audience` forgetter.
- **Inbox:** `PRODUCT_CONTEXT_SOURCE.PICKED`. **Social:** `postService.recentProductIds`.
- decisions: Q5 implemented; Q7 (20-character button labels), Q8 (what the count counts) added. Contracts: inbox,
  audience, automations, social.

## Seams for U3
- **Strip (A5):** `productAnswers.counts(orgId, indiaToday(yesterday))` → `{ questions, answered, needYou }`.
  "Opens the ones still needing the shop": `AutoAnswer` rows with outcome ≠ ANSWERED for that day give the
  conversation ids (add a read on `autoAnswerRepository`).
- **Switch:** product answers still run whenever replies are on; U3 adds the part's own switch (`parts`), which
  `decideFor` should read before computing `asked`/`candidates`.

## Surprises
- Instagram cuts reply-button labels at 20 characters; WhatsApp's source draws no buttons yet.
- The fixture org holds other tests' published posts, so which-one tests use a unique word to rank theirs first.
- `recentProductIds` orders `PostDestination` by `publishedAt` joined to the post's org; no index on `publishedAt`. Closed without one: the join plan is bounded by the shop's posts (product-answers Q10).

## Review (fresh context)
- Fixed: a count lost when the worker died between send and count (now written on the replay too); a refused send
  uncounted (now NOT_ANSWERED); a second which-one tap counted as a new question (a tap now only flips); public
  comments counted (DMs only); which-one with every product gone sent no buttons (now a person); ux.md copy cites Q7.
- Not changed: a back-in-stock tap on a product already back is still kept (demand-alerts re-checks at send).

## How to verify
- `npx vitest run tests/unit/product-answers.test.ts tests/unit/auto-reply-rules.test.ts`
- Integration (local db): `tests/integration/product-answers.test.ts` (A4, D4, Q5, D5, A5/D6).
