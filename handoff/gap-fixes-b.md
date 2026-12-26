# Handoff — gap fixes, lane B (listing-chat, voice-input, video-input, sale-preview)

- **Written:** 2026-12-26, branch `gaps-b` (from `ccr-4b1a676a-hyk21k` at 0ca11ee3). Local build mode: committed, never pushed. No migration. [CONTRACT]: `chatReadSchema` and `chatApiClient.read` gain an optional `messageKey`.
- **Source:** acceptance-report.md 8c and the unit handoffs. Phone width was NOT viewed (no sign-in in the sandbox).

## Fixed
- chat: a retry of one typed message records the words once (`messageKey`); "Same as…" also asks for the product's own category (ten a time); a number typed while the name card is open is answered; "Reading your answer…" at once (C5 Loading); the team with no pickup address is told why stock cannot save; a typed answer for a hidden marketplace card says where it was kept; the "Saved. {marketplace}…" line goes on the next pick; dead `NUMBERS_COPY` keys removed; "Type it or speak it." added to the first message in all five languages (NEEDS THE OWNER'S NATIVE READ, with the other chat sentences).
- voice: the unusual-price sentence names the category; `voice-box.test.tsx` uses `tests/helpers/fake-microphone.ts`; `queueKey` eslint-disables gone; `onblocked` on the IndexedDB open says to close other tabs; test for a note still written out when a card changes question.
- video: camera-blocked copy and the "for buyers to watch" hint wired; announcements every 25%; a 5-minute limit on the conversion (file goes as picked); the compression test checks codec, bitrate and scale; a failed upload is not "in flight"; a resumed upload the server refuses (404/409/410/422) shows the terminal line; a second Cancel answers success; adopting the server's gallery keeps the form's unsaved removal/reorder; notes typed while the form saves first are sent.
- sale-preview: "Amazon says: {reason}" and "Fix {what}, and we'll send it again." on the success screen and the product page; "Fix it in chat" only when an issue has a fact, else "Open {marketplace} listing"; the chat reads the refusal on opening a product with an attention listing; one line when the places cannot be read; unused keys (`fixAndResend` now used; `checking`, `showMore`, five `PRODUCT_STEPS_FORM_COPY` keys) removed.

## Not done
- A line typed on a NEW product before its draft exists: not reproducible. With no chat the reading state is null, so the message goes through `ensure` (a draft is made) and is recorded by the server. The paused-reading case needs a draft first.
- A typed message while reading is paused is not recorded on the server: by design (listing-chat Q11).
- Sale-preview Q1 (live side panel from `lg`): a redesign.
- "Checking…" row of P7: the product page is a server read with no loading state of its own; the unused key was removed, nothing rendered.
- Not small / out of scope, unchanged: a Cancel while offline can leave one waiting upload until it expires; the video line shows an icon, not a thumbnail; U5 `ALREADY_USED` does not re-read the gallery (the 30 s poll picks it up).

## Verify
`npx vitest run tests/unit/chat-reading.test.tsx tests/unit/voice-box.test.tsx tests/unit/voice-u4-parts.test.tsx tests/unit/video-link.test.tsx tests/unit/video-phone.test.ts tests/unit/video-found.test.tsx tests/unit/video-found-form.test.tsx tests/unit/sale-preview-after.test.tsx tests/unit/offline-db-blocked.test.ts`; `DATABASE_URL=postgresql://burhanuddin.c@127.0.0.1:5434/bhendi_bazaar_ci npx vitest run tests/integration/listing-chat-read.test.ts tests/integration/video-read.test.ts`.
Phone: on a new product type a message while reading works; Record with the camera blocked; the product page of a refused Amazon listing; the chat opened from "Fix it in chat".
