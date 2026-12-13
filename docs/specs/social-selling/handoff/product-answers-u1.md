# product-answers U1: reference, intent, answer

- **Status:** done
- **Commit:** `product-answers unit 1: reference, intent, card [CONTRACT] [MIGRATION]` (this file's commit)
- **Verified:** 2026-12-04

## What changed
- **Migration** `20261203150000_conversation_product_context`: `Conversation.productContext` (JSONB, nullable).
- **Inbox:** `inboxContext.setProductContext` (`inbox-context.service.ts`), written by `conversationCare.setProductContext`
  under the feed lock, DM only; `ProductContext` + `PRODUCT_CONTEXT_SOURCE` + `PRODUCT_CONTEXT_MAX` in `inbox.types.ts`;
  `AutomaticReplyContext.productContext` (parsed, null if unreadable).
- **Catalog:** `productService.idsBySlug`, `productService.forAnswer` (`AnswerProduct`: list price, onSale, onHand,
  family members with the axis label) in `product-message.read.repository.ts`.
- **Channels:** Instagram `ig_post` share → `MESSAGE_KIND.SHARE` with `storyRef = ig_post_media_id` (Q6).
- **Automations:** `product-answers.ts` (pure: `asksAboutProduct`, `productSlugsIn`, `productCard`);
  `product-answer.service.ts` (`referenceOf` in D1 order: catalogue item, our product link, story reply / shared
  post via `postService.byPlatformPost`; `remember`; `answer` read live via `resolveProductPrice` and the bidding lock;
  Buy = checkout link, `pickSize` for a family). `decide` gains `AUTO_DECISION.PRODUCT` after the common questions,
  before the greeting, only with exactly one product in view. A comment DM sets the DM's context to the rule's live products.
- decisions: Q4 (links, not buttons; no photo), Q5 (several in view → U2's which-one), Q6 added; ux.md and trd.md D3 updated for Q4.

## Seams for U2
- **Which-one (D4, Q5):** `decideFor` computes `inView`; with 0 or ≥2 products and `asksAboutProduct`, U2 adds the decision
  (reply buttons, a payload like `AR:P:<productId>`; `buttonOf` in `auto-reply-rules.ts` parses only `AR:Q:`/`AR:TALK` now).
  A tap should call `productAnswers.remember` and answer.
- **Out of stock:** `productCard` OUT_OF_STOCK state is where "Tell me when it's back" goes (D5); the card is text, so the
  button rides `sendOrDrop`'s `buttons`.
- **Counts (D6):** the answer's send key is `<conversation>:<message>:product`; `inboxRead.automaticReplyCounts` can count it.
- **Switch (U3):** product answers run whenever replies are on; there is no separate switch yet.

## Surprises
- The send port carries reply buttons only, so Buy now / See details are links in the text (Q4), as comment DMs do.
- `loadPriceContext`/`loadBiddingLockContext` are React `cache` reads; outside a request they simply run each call.
- Family size labels read the family's first `variantAxis` answer, else the member's name (tests use the name fallback).

## Review (fresh context)
- Fixed: >20 linked products made the context parse throw (now capped); comment-DM context now drops archived products;
  ux/TRD stale copy; Q2 left `decided` (size picked at checkout through the link).
- Not added: an integration test for the comment-DM context write.

## How to verify
- `npx vitest run tests/unit/product-answers.test.ts tests/unit/meta-translate.test.ts`
- Integration (local db): `tests/integration/product-answers.test.ts` (A1, A3, D1, Q1, R6).
