# Spec — listing-chat

- **Summary:** Each product has its own guided chat, reachable from its row, that asks only what is missing
- **Status:** Draft
- **Domain:** listing, catalog, content
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **References:** [decisions.md](decisions.md), [ux.md](ux.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), trd.md, [listing-drafts](../listing-drafts/), [ai-listing-assist](../ai-listing-assist/), [bulk-photo-drop](../bulk-photo-drop/), [product-form](../../own-store/product-form/), [copy-product](../../copy-product/)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
A conversation that makes a product listing. Adding a product opens its chat: the seller adds photos
and a few words, sees what was suggested, then answers short question cards until the product holds
what buyers need. Every product keeps its chat, reachable from its row, and the form is always one
tap away.

## Why
Sellers who freeze at a long form answer a question without thinking: they do it on WhatsApp all
day. Asking one thing at a time, with the answers to tap, gets the details buyers need from sellers
who would otherwise skip them, and teaches what a listing needs by asking for it.

## Requirements
- R1 — "Add product" opens a new product's chat (programme Q2). Its first message asks for photos and
  a few words, with buttons to add photos and to switch to the form.
- R2 — Once there is a photo, the chat offers a suggestion (ai-listing-assist) and shows what it
  filled as one card, each field marked, with "Change" beside each.
- R3 — Then it asks question cards: Bhendi-Bazaar.Com's needs first (programme Q12), then the type's
  questions, then each connected marketplace's, in readiness order (hld.md D9). A card asks
  questions one at a time, with dots for how many there are, each with tappable answers, "Not sure"
  and "Other"; a question allowing several answers lets several be tapped. Picking an answer moves on;
  Back and Next move freely; with no category yet, the first question is what the product is (Q1,
  Q2; programme Q45).
- R4 — After the last question the card lists every answer with Change beside each; Save answers
  applies them to the product and the chat says what changed. Saved answers can be undone (Q3).
- R5 — "Other", or any message the seller types or speaks, in English, Hindi, Gujarati, Urdu or
  Hinglish, is read into the question's answers and shown back to confirm; if it fits none, the card
  is asked again (programme Q3, Q17).
- R6 — Price, MRP, stock and packed weight are asked as cards that show back what the seller said
  ("₹500 for a set of 3 = ₹167 each") to confirm; when unsure they are asked to type it (programme
  Q18).
- R7 — On the type's questions, "Same as…" offers the shop's latest product in the same category and
  a picker for any other; it copies only those answers, shown back to confirm (programme Q20).
- R8 — The chat replies in the language the seller writes in; buttons, cards and answers are in
  English (programme Q3, Q27).
- R9 — When Bhendi-Bazaar.Com's needs are met, the chat says the product is ready and offers Put on
  sale (and, with sale-preview, the ready card). Marketplace questions carry on after, as optional:
  grouped as "For the marketplaces", each saying which marketplace asks it, in the same one-at-a-time
  card; saving them sends the product to each marketplace it is now ready for, and a marketplace
  that turned it down sends the seller here to fix its reason.
- R10 — "Switch to form" opens the same product in the form, showing every answer; "Back to chat"
  returns to where the seller was. Nothing is lost either way (programme Q2).
- R11 — Every product has one chat, opened from its row's actions. A product made without one opens
  with "Here's what buyers still want to know about this product" and its open questions (programme
  Q13). A product with nothing left says so.
- R12 — The chat answers only about this product's listing. Anything else gets "I can help with this
  product's listing — for anything else, use Help" (Q4).
- R13 — When suggestions pause or the AI listing feature is off, question cards still work; typed
  answers are asked to be tapped instead (programme Q32, Q41).
- R14 — A message by the team says so ("Bhendi-Bazaar.Com team"), like team edits (product-form
  Q14).
- R15 — The chat opens at its latest message and loads earlier ones as the seller scrolls up.
- R16 — Removing a draft removes its chat (Q5).
- R18 — The chat shows the same save problems as the form, as messages (listing-drafts R14–R16): an
  answer sent with no connection is marked "Not sent yet" and goes when the connection returns; a
  refused answer gets a reply saying why and asks again; when someone else changed the product, the
  chat says who and what, and asks which to keep.
- R17 — The platform records switches between chat and form and the question at which each happened
  (programme Q23, M8; hld.md D14).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — "Add product" opens a chat asking for photos; adding two and "cotton kurta, M L XL" leads to a
  suggestion card with the fields it filled, each with "Change".
- A2 — The first question card asks Bhendi-Bazaar.Com's missing needs; marketplace questions come
  only after them.
- A3 — With three questions, the dots show three; tapping "Three-quarter" moves to the next; Back
  returns with it still chosen; after the last, the list shows all three, Change reopens one, and
  Save answers applies them.
- A4 — Typing "suti hai" for fabric is shown back as "Cotton?" to confirm.
- A5 — Saying "dedh sau" for price shows "₹150?" to confirm; "₹500 for 3" shows the set and per-piece
  figures.
- A6 — "Same as…" on a kurta offers the shop's latest kurta and copies only its answers, after a
  confirmation.
- A7 — A seller writing in Gujarati gets the chat's replies in Gujarati and the cards in English.
- A8 — With the minimum met, the chat says the product is ready and offers Put on sale.
- A9 — Switching to the form mid-chat shows every answer; "Back to chat" returns to the same card.
- A10 — A product made in the form opens its chat with what buyers still want to know.
- A11 — "How do I ship?" gets the pointer to Help.
- A12 — With suggestions paused, cards still work, and typed answers are asked to be tapped.
- A13 — A team answer shows as from the Bhendi-Bazaar.Com team.
- A15 — Offline, a tapped answer shows "Not sent yet" and is saved when the connection returns;
  after Aamir changes the fabric on another phone, the chat says so and asks which to keep.
- A14 — Removing a draft removes its chat; the switch counts for it stay in the saved query.

## Scope
- **Outcome:** a seller lists a product by answering questions instead of filling a form.
- **In:** R1–R18, A1–A15. Has UI: `ux-start` next. Reuses bulk-photo-drop's question card.
- **Later:** chat about orders or shipping (Q6); a chat across several products (Q7); voice answers
  are voice-input's.

## Open questions
Q16 (the owner's, raised by the UX).
