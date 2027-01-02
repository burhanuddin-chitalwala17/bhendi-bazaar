# Handoff — ai-listing/auto-listing

- **Written:** 2027-01-02, at the end of a working session with the owner, for a new account to pick up
- **Branch:** `ccr-4b1a676a-hyk21k` (worktree `bhendi-bazaar-feature/`). `ai-listing-build` was merged into it and deleted locally; its GitHub copy still exists and is safe to delete
- **Spec:** [`docs/specs/ai-listing/auto-listing/ux.md`](../docs/specs/ai-listing/auto-listing/ux.md) — a **draft**, not signed off. There is no TRD; the work below was built from the owner's direct requests in the session, screen by screen
- **Goal (owner's words):** reduce the shop's confusion and do things for them. Photos in, a listing out, three numbers, one tap

## Where it stands
Built and covered by unit tests; tried by the owner on `localhost:3000`. Not reviewed (`/bb-review` has not run), not merged.
The last full unit run before this commit: every suite passes. Integration and e2e suites were not run.

## What the chat does now (in order)
1. **Photos.** The sheet has one primary button, **Write it for me**. No draft exists until that tap; then one request makes the draft with every photo (`useChatPhotos.commit`, `useChatSuggest.prepare`). There is no Done button and no automatic start on the second photo.
2. **Reading.** The AI writes name, description, key features, category. A failure that is "the model didn't answer" is retried on its own after 2 s and 4 s; after the third failure the chat offers **Try again** (a fresh round) and **Fill it in myself** (`useChatSuggest`, `AUTO_TRIES`). Refusals and limits are never retried.
3. **Pictures.** After the reading, two **Improve with AI** runs on the cover photo (`server/content/auto-scenes.service.ts`): a setting picked by product type, plus the reading's name and key features in the brief, the `product-only` face rule (no person, hands, arms or mannequin; prompt version `listing.product-only.v1`). Paid from the shop's credit (~₹12.64 each) behind `FEATURE.IMAGE_ENHANCEMENT`. Any refusal shows no card. Pictures are saved to the Photos library as soon as they are made; **Use both** adds them to the gallery, **Not these** leaves them in the library.
4. **Numbers.** Price, stock, packed weight. Never guessed.
5. **Put on sale.** The ready card now comes before the optional questions and scrolls into view.
6. **More details.** Optional questions wait behind "Want to add more details?". A question with more than 6 answers is a searchable combobox, not chips. A review list where everything was skipped folds to one line with **Open**.

## The preview (one component everywhere)
`src/components/shared/forms/product/BuyerPreview.tsx` is the one buyer preview — chat (side panel from `lg:`, a card in the chat below it), new-product form and edit screen. It follows the live product page: gallery with counter and thumbnails, title in the display face, category under it, price with "Inclusive of all taxes", key features, "Product details".
In the chat it edits **in place**: a pencil on name, price, stock, packed weight, key features and description turns that part into a box with Save/Cancel (`useChatScreen.savePart`: words as a field set, numbers as a numbers set; an unusual price is asked once). The category picker lives here too. The form and edit screen show the same preview **without** the pencils.

## Other changes the owner asked for
- Chat layout: the message box is pinned to the bottom, one rounded box with mic and send inside; content never scrolls under it (`scroll-clear-composer`, `min-h-chat` in `globals.css`).
- Send is **disabled** (no spinner) while a message is read or the box is empty; **Enter** sends, Shift+Enter is a new line. This is the one recorded exception to "busy is `pending`, never `disabled`" (`src/components/CLAUDE.md`; ratchet raised to 97).
- **Undo** is not shown in the chat any more; a saved value is changed again from the preview.
- The "what we wrote" card is gone for a draft; kept only for a product already on sale, where its **Use this** is the way to apply the words.
- Voice: recording is a centred pop-over (bottom sheet on a phone) with Done / Start over; the text box stays under it and receives the words. A slow start says so after 4 s and offers Cancel.
- `Permissions-Policy` now allows `microphone=(self)`: it was `microphone=()`, which blocked the chat's voice notes on every page.
- Product type measures are no longer required for Bhendi-Bazaar.Com (migration `20261228090000_store_asks_no_measures`); a marketplace still asks through its own readiness.

## Open — decide or do next
1. **Reading model.** `gemini-3.8-flash` was timing out / 503 on every try in the owner's tests; `gemini-3.5-flash-lite` answered in 2–4 s. Proposed: set `WRITING_MODEL_LISTING_SUGGEST="gemini-3.5-flash-lite"` and make each automatic retry start on the first model, so one bad model can't sink all three tries. Awaiting the owner's go-ahead.
2. **Silent failures.** No credit, plan limit or every image model failing shows nothing to the shop and nothing to the platform. The owner was asked whether to alert the platform or tell the shop; no answer yet.
3. **Chat questions.** The message reader knows only answers, field text and numbers; "what's missing?" gets the fixed off-topic line. Adding a fourth intent is a feature with its own cost per message — owner undecided.
4. **Form and edit screen** use the new preview but not its pencils. Ask before adding.
5. **Islamic-wear settings** are "on a hanger" and "folded on a bed"; a rida may look better worn (without a face). Owner not asked to decide yet.
6. **Spec and TRD.** `ux.md` is a draft and there is no TRD; CLAUDE.md's SDLC expects both before a merge. Write them from this note and the code, get the owner's sign-off, then run `/bb-review`.

## Environment the next account needs (names only; values are in the owner's `.env`)
- `IMAGE_GEN_CLOUDFLARE_ACCOUNT_ID`, `IMAGE_GEN_CLOUDFLARE_API_TOKEN` — set. The first model `cf/nano-banana-pro` answered "no credit"; the third, `cf/flux-2-klein-9b`, draws today. The fal fallback (`IMAGE_MODEL_API_KEY`) is also out of credit.
- `VOICE_R2_BUCKET`, `VOICE_R2_ACCESS_KEY_ID`, `VOICE_R2_SECRET_ACCESS_KEY` — **not set**; every voice note fails with "Couldn't write out your note" until they are (`docs/OPERATIONS.md` → "The voice bucket"). The owner may have them on the Oracle VM's `/opt/worker/.env`.
- The worker reads `.env` only at start: restart it (`npm run worker`) after any change. The site reloads `.env` itself, except security headers, which need a restart.

## Not in this commit, on purpose (owner: commit only what the app or its tests need)
The narrated demo videos and their tooling — seven Playwright scenarios with captions and `say` narration, a demo seed, fake AI/storage stubs switched on by `E2E_STUB=1`, and the recording script — plus the pipeline diagram page. They are saved on the owner's machine at `~/bhendi-demo-tooling/` (`files.tar`, `wiring.patch` for the stub wiring, `videos/`). To bring them back: `tar -xf ~/bhendi-demo-tooling/files.tar && git apply ~/bhendi-demo-tooling/wiring.patch`, then `npm run demo:listing`.
The owner also asked for **use-case scenarios generated automatically from the spec**; not started.

## Files to read first
`src/components/listing/chat/useChatScreen.ts` · `ChatCards.tsx` · `ChatPreviewPanel.tsx` · `useChatSuggest.ts` · `useChatPhotos.ts` · `ScenesCard.tsx` / `useAutoScenes.ts` · `src/components/shared/forms/product/BuyerPreview.tsx` · `server/content/auto-scenes.service.ts` · `server/content/generation/prompts.ts` · `src/components/listing/voice/VoiceBox.tsx`
