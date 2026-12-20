# Handoff — listing-chat U4 (the chat frame; UI)

- **Done:** 2026-12-20, lane 3, branch `ai-listing-lane3` (a `wip:` commit, d3f97a93, preceded the unit commit). No migration, no contract.
- **Closes:** C1 (frame states), C10, C11, D8's frame words, D10; A9 and A10 on screen (frame only: the picks-saved half of A9 is U5's, since there are no cards yet).

## What exists
- Pages: org `products/[id]/chat/page.tsx` (server; reads through `orgChatDAL`, another shop's product shows "This product no longer exists."), admin `products/[id]/chat/page.tsx` (`adminChatDAL`), and `products/new/page.tsx` now renders the chat unless `?view=form` or `?copyFrom=` (the form moved there, D10/Q9). `ROUTES.org.newProductForm / productChat / editProductAt`, `ROUTES.admin.productChat / editProductAt`.
- `components/listing/chat/`: `ChatScreen` (client leaf: header "New product" or the product name, **Switch to form**, "Draft · saved as you go" / "On sale · changes save at once", messages, states, `lg:` summary panel), `MessageList` (30 at a time, IntersectionObserver at the top, "Loading earlier messages…", "Couldn't load earlier messages · Try again", "New since you were here", team label / member name, Help on the off-topic line), `useChat` (open, earlier, `after` on focus / visibility / every 30 s, away >= 10 min marks new), `useChatSwitch` (+ `countSwitch`), `BackToChat`, `chatSource` (shop or team calls), `chat-copy.ts`, `chat-lines.ts`, `chat-messages.ts`, `chat-steps.ts`, `chat-summary.ts`.
- **Switch to form** opens the form at the step holding the open question (`/edit?step=`; a sale-minimum item maps through `saleItemStep`, a fact to its question's step) and counts the move (`switched`, never awaited, failures ignored). The team's move is not counted. **Back to chat** is in the edit and add headers (`ProductEditContainer` `chatOrgId`/`openAt`, `ProductAddContainer`); before the first change it returns to the new-product chat, after it (`onDraftMade`) to `/products/[id]/chat`.
- `ProductForm` gained `openAt` (opening step) and `onDraftMade`; the edit pages read `?step=` through `askedStep` (a closed set, never a typed path).
- C11: **Chat** (shop) / **Chat for shop** (team) in the on-sale row menu, the draft row menu, the product page header and a draft's page.

## For U5 (cards)
- `ChatScreen` has no composer, photo sheet or cards yet. The new-product chat's **Add photos** is a link to the form (`?view=form`) until U5's sheet replaces it; the first message is rendered locally (`FIRST`) because no draft, hence no stored row, exists (D1 makes it on the draft's creation).
- Mount cards inside `MessageList`'s list (or after it) using `chat.questions`, `chat.product.version` and `useChat`'s `chat`; `useChat` exposes `chat`, `status`, `earlier`, `newSinceId`, `loadEarlier`, `retryOpen`. A set's reply is read back by the next `after` poll; U5 should append the returned message locally (a `setChat` seam is not yet exported: add one in `useChat`).
- `lineOf` words SAVED_SET / UNDONE_SET / SUGGESTION / PUT_ON_SALE from fact keys; the five-language sentences are U6 (`CHAT_SENTENCES` has English only; `sentenceFor` falls back to English).
- Words in `chat-copy.ts` are English only; the unit test for five languages is U6's.

## Not done / notes
- C10 Stale ("Saved in the form: {facts}." when the form answered the open question) is not built: it needs the question walk, so it is U5's (useQuestionWalk). Message box and Send are U5/U6's too.
- Review fixes applied: copyFrom link, `?from=` on Back to chat, no autoscroll when reading up, away marker kept across an in-flight poll, valid list markup.
- Left: row/page links build `${base}/${id}/chat` inline beside the neighbouring Edit links; `countSwitch` is called from `BackToChat`; GONE copy for an on-sale product says "draft" (the deck's words).
- Phone width: see the commit body / final report.
- The product row's Chat is shown for archived products too (opens read-only with Restore, per C11).
- The Drafts row has Chat in its menu only; Continue stays the row's one button.

## Verify
`DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/unit/chat-frame.test.tsx`; `npx tsc --noEmit -p .`.
