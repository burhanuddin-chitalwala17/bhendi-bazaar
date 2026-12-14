# Handoff — ai-listing/listing-chat

- **Written:** 2026-12-14, by the planning session, once the owner accepted the TRD (ADR-0085)
- **Spec and TRD:** [`docs/specs/ai-listing/listing-chat/`](../docs/specs/ai-listing/listing-chat/) — trd.md's Delivery is the source; this copies it
- **Feature branch:** `ccr-4b1a676a-hyk21k` (all planning; the chains merge back into it)
- **Programme order and chains:** [ai-listing.md](ai-listing.md)

> Each unit is one new session: paste its prompt, build only that unit, write
> `handoff/listing-chat-u<n>.md` at its end, start the next unit, stop (`.claude/skills/bb-build/SKILL.md`).

## Before the first unit
Built after bulk-photo-drop (programme Q1); it needs listing-drafts U11, ai-listing-assist U7 and bulk-photo-drop U6 (`QuestionCard`, price sense).

## Units

### U1 — after bulk-photo-drop U6 · [MIGRATION] · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/listing-chat unit 1` — on branch `ai-listing-build`, reading `handoff/listing-chat.md` and the previous unit's handoff
- **What:** The conversation: tables, repository, the service's read path and `recordMessage`, the chat's upsert, question sections, the measure's switch columns, the GET and switch routes and the admin GET (D1, D2, D11, D12 in part).
- **Files:** `listing/chat/chat.repository.ts`, `listing/chat/chat.service.ts`, `listing/chat/chat.types.ts` (all new), `listing/listing-questions.service.ts`, `listing/product-measure.service.ts`, `prisma/schema.prisma`, migration, the GET and switch routes under `src/app/api/org/[orgId]/products/[id]/chat/` and the GET under `src/app/api/admin/products/[id]/chat/`, `server/subscriptions/feature-registry.ts`, `tests/unit/module-boundaries.test.ts`, `docs/contracts/listing.md`.

### U2 — after U1 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/listing-chat unit 2` — on branch `ai-listing-build`, reading `handoff/listing-chat.md` and the previous unit's handoff
- **What:** Sets with replay and origins, undo, conflicts, the numbers set with stock and the pack fact, copy preview and Copy answers, their admin twins, the `SUGGESTION` and `PUT_ON_SALE` messages (D1's writers, D3, D5, D6, D7, D9's team). Closes A3, A5's saving, A6, A13, A15 server side.
- **Files:** `lib/validation/schemas/chat.schema.ts` (new), `listing/chat/chat.service.ts`, `listing/chat/chat.repository.ts`, `server/listing/listing-facts.ts`, `server/listing/fill-facts.ts`, `server/catalog/admin.product.service.ts`, `server/catalog/product.repository.ts` (`patchDraft`'s origins), `content/assist/assist.service.ts` and listing-drafts' put-on-sale service (their messages), the sets, undo and copy-preview routes and their admin twins, `server/subscriptions/feature-registry.ts`, `tests/unit/file-cohesion.test.ts`, `tests/integration/db-ops-budget.test.ts`, `docs/contracts/catalog.md`.

### U3 — after U2 · [CONTRACT]
- **Prompt:** `/bb-build ai-listing/listing-chat unit 3` — on branch `ai-listing-build`, reading `handoff/listing-chat.md` and the previous unit's handoff
- **What:** Reading: `CHAT_READ`, its prompt, input cap and reply parsing, the read route with its replay, the language (D4, D8's language). Closes A4, A5's reading, A7's language, A11, A12 server side.
- **Files:** `content/writing/writing.types.ts`, `content/writing/prompts.ts`, `content/writing/reply.ts`, `listing/chat/chat-read.ts` (new), the read route, `server/subscriptions/feature-registry.ts`, `docs/contracts/content.md`.

### U4 — after U3
- **Prompt:** `/bb-build ai-listing/listing-chat unit 4` — on branch `ai-listing-build`, reading `handoff/listing-chat.md` and the previous unit's handoff
- **What:** The chat frame: the pages, the screen, messages and paging, the admin page and row actions, Switch to form and Back to chat (C1, C10, C11; D8's frame, D10). Closes A9, A10 on screen.
- **Files:** `app/(org)/org/[orgId]/products/[id]/chat/page.tsx` (new), `src/app/(org)/org/[orgId]/products/new/page.tsx`, `components/listing/chat/` (new: `ChatScreen.tsx`, `MessageList.tsx`, `chatApiClient.ts`, `adminChatApiClient.ts`, `useChat.ts`, `chat-copy.ts`), `src/components/shared/forms/product/ProductStepsForm.tsx`, the products row menu, `server/shared/routes.ts`, the admin product page.

### U5 — after U4
- **Prompt:** `/bb-build ai-listing/listing-chat unit 5` — on branch `ai-listing-build`, reading `handoff/listing-chat.md` and the previous unit's handoff
- **What:** Cards: the photo sheet and suggestion card, question cards with picks held offline, sets, undo and the offline queue on screen (C2–C4, C9). Closes A1–A4, A15 on screen.
- **Files:** `components/listing/chat/` (`PhotoSheet.tsx`, `SuggestionCard.tsx`, `useQuestionWalk.ts`, `useCardPicks.ts`, `useChatSets.ts`), `lib/offline/draft-store.ts`, `components/listing/QuestionCard.tsx` (bulk-photo-drop U6).

### U6 — after U5
- **Prompt:** `/bb-build ai-listing/listing-chat unit 6` — on branch `ai-listing-build`, reading `handoff/listing-chat.md` and the previous unit's handoff
- **What:** Typed reading on screen, the numbers card, Same as…, ready and marketplaces with C8's interim words, the five-language sentences (C5–C8; D4, D6–D9). Closes A5–A8, A11–A14 on screen.
- **Files:** `components/listing/chat/` (`NumbersCard.tsx`, `useChatRead.ts`, `useCopyAnswers.ts`, `chat-copy.ts`), the remove sheet's copy, `unit/chat-copy-languages.test.ts` (new).

## After the last unit
Start `ai-listing/sale-preview` U1 on `ai-listing-build`, as [sale-preview.md](sale-preview.md) says, under the three-session limit.
