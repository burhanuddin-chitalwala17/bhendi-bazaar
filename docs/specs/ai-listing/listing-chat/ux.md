# UX — ai-listing/listing-chat

- **Status:** Signed off
- **Verified:** 2026-12-13
- **Prototype:** the programme's, signed off (programme Q43): https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN ·
  source [../prototype/](../prototype/). Screens this part uses: **2 · New product opens its chat**
  (`ChatStart.dc.html`), **3 · Photos and a few words** (`Photos.dc.html`; its "Add a video instead"
  is video-input's), **4 · Writing the suggestion** (`Writing.dc.html`), **5 · Suggestion and first
  questions** (`Suggestion.dc.html`), **6 · Price, stock, weight confirmed** (`Price.dc.html`),
  **10 · Switched to the form** (`Form.dc.html`), **12 · Suggestion couldn't be written**
  (`AiFailed.dc.html`), **14 · Offline and refused saves** (`Offline.dc.html`, as chat messages),
  **23 · Suggestion came back partly** (`PartialSuggestion.dc.html`), **25 · Marketplace details in
  the chat** (`MarketplaceChat.dc.html`). No new screen was drawn. The prototype's "Key points"
  reads "Key features" here (ai-listing-assist Q26).
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [../decisions.md](../decisions.md),
  [../hld.md](../hld.md) D3, D5, D9, D10, D14, [../listing-drafts/ux.md](../listing-drafts/ux.md),
  [../ai-listing-assist/ux.md](../ai-listing-assist/ux.md), [../bulk-photo-drop/ux.md](../bulk-photo-drop/ux.md)
  (the question card), copy-product's picker, today's category-change sheet

> Phone first (~360px). The chat is a way of filling the same product the form fills: every answer is
> a field of the product, and the chat's messages only record what was asked and changed (hld.md
> D10). Cards, answers and buttons are in English; the chat's own sentences come in the seller's
> language (programme Q3, Q27; Q15 below). Suggestion moments reuse ai-listing-assist's words; save
> problems reuse listing-drafts' words, as messages (R18). Nothing is greyed out.

## Screens
| # | Screen | Route | Reached by | Serves | Prototype |
|---|---|---|---|---|---|
| C1 | The chat | New: `/org/[orgId]/products/new`; once the draft exists `/org/[orgId]/products/[id]/chat` (Q9). The team: the same under `/admin/…` | Add a product; a row's **Chat**; Back to chat | R1, R8, R11, R12, R14, R15 | 2 |
| C2 | Photo sheet "Photos and a few words" | Sheet over C1 | **Add photos** | R1, R2 | 3 |
| C3 | Writing, then the suggestion card | Messages in C1 | Write it for me | R2 | 4, 5, 23 |
| C4 | Question card | Message in C1 | After the suggestion; after each saved set | R3, R4, R5, R7, R13 | 5, 25 |
| C5 | Numbers card | Message in C1 | Price, MRP, stock or weight is next | R6, R13 | 6 |
| C6 | "Same as…" picker | `ResponsivePicker` over C1 | **Same as…** under a type question | R7 | — (copy-product's picker) |
| C7 | Ready message | Message in C1 | The minimum is met | R9 | 7 (its sentence; the card is sale-preview's) |
| C8 | "For the marketplaces" | Message in C1, after C7 or on a product on sale | Marketplace questions remain | R9 | 7 (its optional line), 25 |
| C9 | Save problems, as messages | Messages and marks in C1 | Offline, refused, someone else's change | R18 | 14 |
| C10 | Form, with Back to chat | New: `/org/[orgId]/products/new?view=form`; then `/org/[orgId]/products/[id]/edit` | Switch to form | R10, R17 | 10 |
| C11 | A row's **Chat** action | Products list and a product's page (shop and admin) | Row menu | R11, R14 | 1 |

This part moves the new-product **form** from `/products/new` to `/products/new?view=form`
(listing-drafts S2 and ai-listing-assist W1 are amended to say so): "Add a product" now opens the
chat (R1).

**No UI, by design:** R16 (a removed draft's chat goes with it) and R17's counts, read in the
saved query. Removing is listing-drafts S5, whose sheet adds "Its chat goes too."

## Journeys
1. **A new product, by chat (A1–A3, A8).** Products → **Add a product** → C1 "New product",
   "Draft · saved as you go", first message: "Let's list your product. Add a few photos — the
   front, the back, a close-up, and the label if it has one." and "Then tell me about it in your
   own words — English, Hindi, Gujarati, Urdu or Hinglish." with **Add photos** → C2: adds Front and
   Back, types "cotton kurta, hand block print, sizes M L XL" → **Write it for me** → C3 "Writing
   your listing…" → "Here's what we wrote. Check it and change anything." with Name, Description,
   Key features, Category, each with **Change** → C4 "Buyers will want to know", "Question 1 of 3"
   with dots, "Sleeve length": Full · Three-quarter · Half · Sleeveless · Not sure · Other → taps
   **Three-quarter** → next → **‹ Back** shows it still chosen → after the last, "Check your answers
   before saving them." with each answer and Change → **Save answers** → "Saved: sleeve length,
   fit, wash care." with **Undo** → C5 → C7 "That's everything buyers on Bhendi-Bazaar.Com need.
   Your product is ready." with **Put on sale**.
2. **Numbers in words (A5).** C5 asks "What's the price, how many do you have, and how heavy is it
   packed?" → types "dedh sau, 5 piece hai, packing ke saath 300 gram" → "Check these numbers":
   Price, per piece ₹150 **Yes** · Type it; In stock at Home, Kurla 5 pieces **Yes** · Change;
   Packed weight 300 g **Yes** · Change → **All correct**. "₹500 for 3" asks "₹500 for the set of 3,
   or ₹500 each?" (Q16).
3. **Typed answers (A4, A7).** On "Fabric", types "suti hai" → "Fabric: Cotton?" with **Yes** · No,
   ask again. Writing in Gujarati, the chat's sentences come back in Gujarati; cards stay English.
4. **Same as another product (A6).** Under a type question → **Same as…** → C6 offers "Your latest
   kurta: Rayon kurta, green" first and a search → picks it → "Copy these 4 answers from Rayon
   kurta? Fabric: Rayon · Sleeve: Full · Fit: Straight · Care: Hand wash" → **Copy answers**.
5. **Switch and come back (A9).** Mid-card, two questions picked → **Switch to form** → "Your 2
   answers so far are saved." → the form at the step holding the current question, every answer
   shown, "Draft saved just now" → **Back to chat** → the same card, at the next question (Q14).
6. **An existing product (A10).** Products → a product made in the form → **⋯** → **Chat** → C1
   opens with "Here's what buyers still want to know about this product" and its open questions;
   with none: "This product has everything buyers usually ask. To change something, tap Change on
   any answer, or switch to the form."
7. **Off topic, paused, team (A11–A13).** "How do I ship?" → "I can help with this product's
   listing — for anything else, use Help." with **Help**. Suggestions paused → cards still work; a
   typed answer gets "Suggestions are paused, so I can't read typed answers right now — tap an
   answer above."; the numbers card shows boxes to type in. A team answer shows "Bhendi-Bazaar.Com
   team" above it.
8. **It goes wrong (A15).** Offline → **Save answers** → the saved set shows "Not sent yet" → the
   connection returns → it sends, the mark goes. Aamir changes the fabric to Silk on his phone →
   the chat: "Aamir changed Fabric to Silk 2 minutes ago. Which should it be?" **Silk** · **Cotton**.
9. **Marketplace details (R9).** On a draft, after C7: "Optional: Amazon also asks for a barcode and
   the brand. Answer now, or any time later." **Answer now** · Later. On a product on sale: "It's on
   sale on Bhendi-Bazaar.Com. To sell it on Amazon too, it needs 2 more answers. It stays on sale
   here whatever you choose." → "For the marketplaces", each question "asked by Amazon" → **Save
   and send to Amazon**.

## State matrix — C1 The chat
| State | What the person sees | Action |
|---|---|---|
| First use | New product: header "New product", **Switch to form**, "Draft · saved as you go"; the first message (journey 1) with **Add photos**; message box "Message" | Add photos |
| Empty | Existing product with nothing left: "This product has everything buyers usually ask. To change something, tap Change on any answer, or switch to the form." | Switch to form |
| Loading | Opening: the header and three skeleton message rows; then the latest messages, scrolled to the bottom (R15). Scrolling up: "Loading earlier messages…" at the top | — |
| Partial | Earlier messages failed to load on scroll: "Couldn't load earlier messages · Try again" at the top; the rest works | Try again |
| Success | Each saved set gets a short reply naming what changed: "Saved: fabric." A product on sale: header "On sale · changes save at once", and each reply "Saved — buyers see it now." | — |
| Retryable error | The chat itself failed to open: "Couldn't open the chat. Try again, or switch to the form." | Try again · Switch to form |
| Terminal error | The product was removed: listing-drafts' "This draft was removed on another device." with **Back to drafts** | Back to drafts |
| Refused | Off-topic message (R12): "I can help with this product's listing — for anything else, use Help." with **Help**. Archived product: "This product is archived. Restore it to change it." (today's words) with **Restore**; the history stays readable | Help / Restore |
| Stale | Returning after 10 minutes or more: new messages load at the bottom with "New since you were here" above them. Another member in the same chat at once: their saved sets appear at the next read, with their name | — |
| Long content | A long message from the seller wraps fully; the chat's own replies stay under 3 lines by design; the product name in the header ends in "…" | — |
| Many items | Hundreds of messages: 30 at a time, earlier ones on scroll (R15) | — |
| Slow | A typed message being read (an AI call) over 3 s: "Reading your message…"; past 15 s: "I couldn't read that just now. Tap an answer above, or try again." | Try again |
| Phone / tablet / desktop | Phone: full screen, message box above the keyboard, header sticky. `md:` the chat in a centred column, header actions as text buttons. `lg:` the chat beside a product summary panel (photo, name, price, what's left), which sale-preview turns into its preview | — |

**What a typed message does** (R5, programme Q17): it is read once (an AI call) and shown back to
confirm before anything changes. An answer to the open card's question: "{Fact}: {answer}?" An
answer to a different question it fits: "{Fact}: {answer}?" all the same. A change to a field:
"Change the name to "{text}"?" with **Yes** · No. A number goes to C5, never straight in (programme
Q18). A phone number, email, UPI id, handle or link is left out of whatever is saved, with "I left
out contact details — buyers reach you through Bhendi-Bazaar.Com." (programme Q35). A message from
the team carries "Bhendi-Bazaar.Com team"; from another member, their name (R14).

## State matrix — C2 Photo sheet
| State | What the person sees | Action |
|---|---|---|
| First use | Title "Photos and a few words"; four slots "Front · Back · Close-up · Label" (each takes a photo or picks one), then "Tell us about it" notes box with the language hint; **Write it for me** · I'll write it myself; provider line (ai-listing-assist W1) | Add a photo |
| Empty | No photo and Write it for me: "Add a photo first — we write from your photos." | Add a photo |
| Loading | Each slot shows its own upload progress | — |
| Partial | 2 photos: "2 photos · both look clear and bright. A close-up of the print helps buyers most." (checks on the phone only, Q10). A failed upload: the slot shows "Couldn't upload · Try again" | Try again |
| Success | Write it for me → sheet closes → C3. I'll write it myself → sheet closes, the chat asks the minimum's questions (Q12) | — |
| Retryable error | Offline: photos wait ("Waiting to upload"); Write it for me: ai-listing-assist's offline line | — |
| Terminal error | A file refused: today's media manager words on the slot | Remove |
| Refused | Limits and pauses, and the feature off: ai-listing-assist W1's messages ("…paused until 1 {month}" / "…isn't available right now"), then "I'll write it myself" offered as the way on | I'll write it myself |
| Stale | n/a — the sheet shows what this device just did | — |
| Long content | Notes up to 2,000 characters (ai-listing-assist Q22) | — |
| Many items | More than four photos: "+ Add more" after the slots, up to today's 10 | — |
| Slow | Uploads over 3 s: per-slot progress; Write it for me waits for them (ai-listing-assist W1 Loading) | — |
| Phone / tablet / desktop | Phone: full-height sheet. `md:` and `lg:` a centred dialog | — |

## State matrix — C3 Writing and the suggestion card
| State | What the person sees | Action |
|---|---|---|
| First use | "Writing your listing…" as a chat message with ai-listing-assist W2's lines; messages typed meanwhile wait and are read after | — |
| Empty | Nothing usable came back: "We couldn't use what came back. Fill it in yourself, or try again." | Try again · Fill it in myself |
| Loading | As W2 | — |
| Partial | "Here's what we could write. Check it and change anything." with the fields that passed; no category: the next card is "What is it?" marked "Needed first" (programme Q45), its answers the likely categories and "Something else" (a search) | Pick |
| Success | "Here's what we wrote. Check it and change anything." Name, Description, Key features, Category, each with **Change** (Name, Description, Key features edit inline in the card; Category opens the category picker and, when answers won't carry over, today's category-change sheet); "{n} fields written for you · not checked yet". On a product on sale the card fills nothing: it offers each field with **Use this**, and "Buyers see this only after you use it." | Change / Use this |
| Retryable error | "We couldn't write this just now. Fill it in yourself, or try again in a moment. Nothing you typed has changed." | **Try again** · Fill it in myself |
| Terminal error | "We couldn't use this photo. Try another — the product on its own, in good light." | **Replace photo** |
| Refused | Limits, pauses, feature off: W1's messages as a chat reply; then "Meanwhile — what is it?" with category answers, since questions never need the AI | Pick |
| Stale | The rules of ai-listing-assist W2 Stale (left, put on sale, photo removed) | — |
| Long content | Description in the card shows 4 lines and "Show all" | Show all |
| Many items | Five key features as five lines | — |
| Slow | As W2: "Taking a little longer…" at 10 s, failure at 15 s | — |
| Phone / tablet / desktop | Card full width of the chat column at every size | — |

"What is it?" without a suggestion offers the shop's most used categories, then "Something else"
(search). "Fill it in myself" and "I'll write it myself" ask the minimum in turn (Q12): "What is
it? Give it a short name." (typed, taken as written), the category, "Describe it in a few lines —
what it is, what it's made of, its size." (typed, taken as written), then C5.

## State matrix — C4 Question card
| State | What the person sees | Action |
|---|---|---|
| First use | Lead "Buyers will want to know"; "Question {i} of {n}" with dots; the question; its answers as chips with "Not sure" and "Other"; a question allowing several answers says "Pick all that apply" and shows **Next** instead of moving on; **Same as…** under the type's questions (R7); **‹ Back** · **Skip ›** (Next once answered) | Tap an answer |
| Empty | No questions left: no card; the chat goes to C5 or C7. Back on question 1: "This is the first question." | — |
| Loading | n/a — questions come from readiness, computed inline (hld.md D9) | — |
| Partial | Picks are held on this device until Save answers, and kept if the seller leaves or closes the app (the card reopens with them). Switch to form saves the picks so far first: "Your {n} answers so far are saved." (Q14). Skipped and "Not sure" show in the review list; "Not sure" saves nothing and isn't asked again in this card | Change |
| Success | After the last: "Check your answers before saving them." each with **Change** → **Save answers** → "Saved: {facts}." with **Undo** → "Undone — {facts} back as they were." On a product on sale: "Buyers see these as soon as you save." above Save answers | Save answers / Undo |
| Retryable error | Save answers failed: "Couldn't save these just now. Your answers are kept — try again." | Try again |
| Terminal error | n/a — answers are the type's permitted ones; "Other" is read (R5) | — |
| Refused | "Other" or a typed answer that fits none: "I couldn't match that to {question}. Pick one of these, or say it another way." and the card again. Suggestions paused: "Suggestions are paused, so I can't read typed answers right now — tap an answer above." Feature off: "Typed answers can't be read right now — tap an answer above." (Q11) | Tap an answer |
| Stale | A question answered meanwhile in the form or on another device drops out; the dots recount | — |
| Long content | A question wraps to two lines; an answer chip wraps inside itself | — |
| Many items | More than 12 answers (colours, sizes): chips wrap and a search box sits above them | Search |
| Slow | Reading "Other" over 3 s: "Reading your answer…" | — |
| Phone / tablet / desktop | Same card at every size | — |

This is bulk-photo-drop's card for one product: its "asked of {n} products" line, ticks and Undo
are absent here; one question at a time with dots and a review list is this part's (Q1). Undo is
offered on the last saved set, whatever saved it: Save answers, All correct (C5) or Copy answers
(C6) (Q3).

## State matrix — C5 Numbers card
| State | What the person sees | Action |
|---|---|---|
| First use | "What's the price, how many do you have, and how heavy is it packed?" with a hint "Type it — e.g. 899, 5 pieces, 300 g." | Type |
| Empty | Sent with no numbers: "I didn't find a number. Type the price in rupees, like 899." | Type |
| Loading | "Reading your answer…" | — |
| Partial | Some found: "Check these numbers" with the ones found; for the rest, a box each: "Price: type it in rupees" | Type it |
| Success | "Check these numbers": "Price, per piece · ₹150" **Yes** · Type it; "In stock at {location} · {n} pieces" **Yes** · Change; "Packed weight · {g} g" **Yes** · Change; "We only ever use the numbers you give us. Nothing here is filled in for you." → **All correct** → "Saved: price, stock, packed weight." with **Undo** | All correct |
| Retryable error | Save failed: "Couldn't save these just now. Your numbers are kept — try again." | Try again |
| Terminal error | Unreadable after two tries: "Please type the price as digits, like 899." with a number box | Type it |
| Refused | Read two ways: "₹500 for the set of 3, or ₹500 each?" with both as answers, and what will be saved under each (Q16). Unusual for the category: "₹{x} is unusual for {category}. Type it again to be sure." No location yet: listing-drafts' no-address line and today's pickup address sheet. Suggestions paused or the feature off: no reading; three boxes instead, "Price (₹)", "Stock" with a location pick, "Packed weight (g)", then the same "Check these numbers" | Choose / Type it |
| Stale | A number changed elsewhere since: C9 Refused | — |
| Long content | n/a — numbers | — |
| Many items | Several locations: "Where is it kept?" with each location as an answer, then the count | Pick |
| Slow | "Reading your answer…" past 3 s | — |
| Phone / tablet / desktop | Same card at every size; number boxes open the number keyboard | — |

MRP is asked the same way when a channel needs it. Nothing here is ever suggested (programme Q18).

## State matrix — C6 "Same as…" picker
| State | What the person sees | Action |
|---|---|---|
| First use | "Copy answers from" · "Your latest {category}: {name}" first, then "Search your products" | Pick |
| Empty | No other product in this category: "No other {category} yet. Answer these here." (search still finds others) | Close |
| Loading | Today's picker skeleton | — |
| Partial | The picked product lacks some answers: "Copy these {k} answers from {name}? It doesn't have {facts}." | Copy answers |
| Success | "Copy these {k} answers from {name}?" with the list → **Copy answers** → "Copied {k} answers from {name}." with **Undo** | Copy answers |
| Retryable error | "Couldn't copy just now. Try again." | Try again |
| Terminal error | A product of another kind: only the questions both share are copied: "{name} is a {its category}; {k} of its answers fit." With none: "None of {name}'s answers fit a {category}." | Copy answers / Close |
| Refused | Answers already given would be replaced: "This replaces {k} answers you gave: {facts}." in the confirmation. Never photos, price, stock or weight (programme Q20) | Copy answers |
| Stale | n/a — read when opened | — |
| Long content | Product names end in "…" | — |
| Many items | Search, as copy-product's picker | Search |
| Slow | Skeleton | — |
| Phone / tablet / desktop | `ResponsivePicker`: sheet on a phone, popover from `md:` | — |

## State matrix — C7 Ready message
| State | What the person sees | Action |
|---|---|---|
| First use / Success | "That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready." with **Put on sale** (listing-drafts S3/S4); sale-preview later adds the ready card here | Put on sale |
| Empty | n/a — shown only when the minimum is met | — |
| Loading / Slow | Put on sale busy (listing-drafts S4) | — |
| Partial | Marked suggestions remain: "{n} things we wrote for you haven't been checked." under the sentence, never stopping it (ai-listing-assist Q7) | Put on sale |
| Retryable error | listing-drafts S4's failure, as a chat reply: "Couldn't put it on sale just now. Your draft is saved. Try again." | Try again |
| Terminal error | Something missing the device didn't know: the chat asks it (listing-drafts S3's list, as a question) | Answer |
| Refused | Changed elsewhere: C9 Refused; already on sale: "This is already on sale." | — |
| Stale | Something removed elsewhere since: the message turns back into the question it now needs | — |
| Long content / Many items | n/a — one sentence | — |
| Phone / tablet / desktop | Same at every size | — |

## State matrix — C8 "For the marketplaces"
| State | What the person sees | Action |
|---|---|---|
| First use | On a draft, after C7: "Optional: {marketplace} also asks for {facts}. Answer now, or any time later." **Answer now** · Later. On a product on sale: "It's on sale on Bhendi-Bazaar.Com. To sell it on {marketplaces} too, it needs {n} more answers. It stays on sale here whatever you choose." Then a C4 card titled "For the marketplaces", each question "asked by {marketplace}" with its hint | Answer now |
| Empty | No marketplace connected, or none needs anything: no card | — |
| Loading | n/a — as C4, computed inline | — |
| Partial | As C4 (picks held, Not sure, Skip) | — |
| Success | On a draft: "Saved. {marketplace} will be ticked when you put it on sale." (Q13). On a product on sale: "Ready for {marketplace} once saved." **Save and send to {marketplace}** → "Saved. Sending to {marketplace} — any problem shows on this product." Only marketplaces a listing can be made for from here are sent (sale-preview Q7) | Save and send |
| Retryable error | Save failed: as C4. Sending failed: "Saved. {marketplace} couldn't be reached — we'll try again." | — |
| Terminal error | A marketplace turned the product down: the card opens on its reason's question, "{marketplace} turned it down: {reason}." (sale-preview's words); when fixed, it is sent again | Answer |
| Refused | The shop lacks the Channels plan: "Selling on marketplaces needs the Channels plan." with today's plan sheet (`LockedAction`) | See plans |
| Stale | As C4 | — |
| Long content / Many items | As C4; each question names who asks it | — |
| Slow | Sending past 3 s: "Sending…"; the answer shows on the product later | — |
| Phone / tablet / desktop | As C4 | — |

Brand is never guessed: its answers are the shop's own name, "No brand" and "Other". One
marketplace sent and another not: each gets its own line (programme Q45).

## State matrix — C9 Save problems, as messages
| State | What the person sees | Action |
|---|---|---|
| First use / Empty / Success | n/a — the chat's normal states are C1's; this matrix is only its failures | — |
| Loading | A saved set being sent: "Sending…" beside it | — |
| Partial | Several sets waiting offline: each marked "Not sent yet", sent in order when the connection returns | — |
| Retryable error | A saved set (Save answers, All correct, Copy answers) sent offline: "Not sent yet" beside it, sent when the connection returns, then the mark goes. Header line: "Not saved yet — we'll keep trying." | — |
| Terminal error | A refused answer (listing-drafts R15): a reply with the reason ("KUR-014 is already used by "Rayon dupatta" in your shop. Pick another, or leave it empty.") and the question again | Answer again |
| Refused | Someone else changed it: "{who} changed {field} to {value} {when}. Which should it be?" with both values as answers (R18; in the form, listing-drafts puts the seller's own change back instead — the chat asks because a sentence can) | Pick |
| Stale | Put on sale elsewhere while sets wait: "This was put on sale on another device. Your waiting answers will change it for buyers — send them?" **Send** · Discard | Send / Discard |
| Long content / Many items | n/a — one line per set | — |
| Slow | "Sending…" past 3 s stays beside the set | — |
| Phone / tablet / desktop | Marks beside messages at every size | — |

## State matrix — C10 Form, with Back to chat
| State | What the person sees | Action |
|---|---|---|
| First use / Success | listing-drafts S2's form, with **Back to chat** in the header instead of "Switch to form", opening at the step holding the chat's current question (A9) | Back to chat |
| Stale | The chat's current question was answered in the form: Back to chat opens at the next unanswered question, with "Saved in the form: {facts}." | — |
| Phone / tablet / desktop | As S2; at `lg:` the chat's summary panel is replaced by the form's buyer preview | — |
| Other rows | listing-drafts S2's, unchanged — this screen adds only the header button | — |

## State matrix — C11 A row's Chat action
| State | What the person sees | Action |
|---|---|---|
| Success | Products row menu and a product's page: **Chat** beside Edit, for drafts and products on sale (Q8); the admin's product page gains **Chat for shop** | Chat |
| Refused | Archived products: Chat opens read-only with C1's archived line | Restore |
| Other rows | n/a — a menu item; what it opens is C1 | — |

## Changes after sign-off (TRD review, 2026-12-13 — accepted by the owner with the TRD, 2026-12-14)
These change words the owner signed off; the owner accepted them with the TRD on 2026-12-14.
- **C8 on a product on sale, until sale-preview is built (Q17).** Success: "Saved. {marketplace} gets
  these when sending to marketplaces arrives." with **Save answers** in place of **Save and send to
  {marketplace}**; no Slow or sending-failed line; the turned-down entry (Terminal error) is
  sale-preview's to add. sale-preview restores the signed-off words (sale-preview Q16).
- **Undo after a change elsewhere (C4).** Refused: "This changed since — Undo isn't possible now." The
  signed-off deck had no words for it; C9 Refused is a choice between two values, which Undo is not.
- **"₹500 for 3" on a type without "Pack of" (C5, Q16).** The read-back offers "₹500 each" or **Type
  it**, with "This kind of product has no 'Pack of'. Give the price for one, or name the set in its
  name." The signed-off "the set of 3, or each?" stays for every type that asks "Pack of".

## Copy deck
Chat sentences (in quotes below, from the chat as a message) are fixed text, written in English,
Hindi, Gujarati, Urdu and Hinglish, and shown in the language of the seller's latest read message;
English until a message is read, and while reading is paused (Q15). Everything else is English.

**Chat frame**
- Header "New product" · **Switch to form** · **Back to chat** · "Draft · saved as you go" · "On sale · changes save at once" · message box "Message" · send `aria-label` "Send"
- First message "Let's list your product. Add a few photos — the front, the back, a close-up, and the label if it has one." · "Then tell me about it in your own words — English, Hindi, Gujarati, Urdu or Hinglish." · **Add photos** (voice-input adds "Type it or speak it.")
- Existing product "Here's what buyers still want to know about this product" · none left "This product has everything buyers usually ask. To change something, tap Change on any answer, or switch to the form."
- "Loading earlier messages…" · "Couldn't load earlier messages · Try again" · "New since you were here" · "Couldn't open the chat. Try again, or switch to the form."
- Off topic "I can help with this product's listing — for anything else, use Help." · **Help**
- Archived "This product is archived. Restore it to change it." · **Restore**
- Team label "Bhendi-Bazaar.Com team"
- Reading "Reading your message…" · "Reading your answer…" · "I couldn't read that just now. Tap an answer above, or try again."
- Read back "{Fact}: {answer}?" · "Change the name to "{text}"?" · **Yes** · "No" · "No, ask again" · "I left out contact details — buyers reach you through Bhendi-Bazaar.Com."
- On sale "Saved — buyers see it now." · "Buyers see these as soon as you save."

**Photo sheet**
- "Photos and a few words" · "Front" · "Back" · "Close-up" · "Label" · "+ Add more" · "{n} photos · {quality note}" · "A close-up of the print helps buyers most." · "Tell us about it" · **Write it for me** · "I'll write it myself" · rest as ai-listing-assist W1

**Suggestion**
- "Here's what we wrote. Check it and change anything." · "Here's what we could write. Check it and change anything." · **Change** · **Use this** · "Buyers see this only after you use it." · "{n} fields written for you · not checked yet" · "What is it?" · "Needed first" · "Something else" · "Meanwhile — what is it?" · failures as ai-listing-assist
- Myself "What is it? Give it a short name." · "Describe it in a few lines — what it is, what it's made of, its size."

**Questions**
- "Buyers will want to know" · "Question {i} of {n}" · "Not sure" · "Other" · "Pick all that apply" · "‹ Back" · "Skip ›" · "Next ›" · "This is the first question." · "Skipped" · "Check your answers before saving them." · **Save answers** · "Saved: {facts}." · **Undo** · "Undone — {facts} back as they were." · "Couldn't save these just now. Your answers are kept — try again." · "Your {n} answers so far are saved." · "Saved in the form: {facts}."
- "I couldn't match that to {question}. Pick one of these, or say it another way."
- Paused "Suggestions are paused, so I can't read typed answers right now — tap an answer above." · off "Typed answers can't be read right now — tap an answer above."

**Numbers**
- "What's the price, how many do you have, and how heavy is it packed?" · "Type it — e.g. 899, 5 pieces, 300 g." · "Check these numbers" · "Price, per piece" · "In stock at {location}" · "{n} pieces" · "Packed weight" · **Yes** · "Type it" · "Change" · **All correct** · "We only ever use the numbers you give us. Nothing here is filled in for you." · "₹{x} for the set of {n}, or ₹{x} each?" · "₹{x} is unusual for {category}. Type it again to be sure." · "I didn't find a number. Type the price in rupees, like 899." · "Please type the price as digits, like 899." · "Where is it kept?" · "Price (₹)" · "Stock" · "Packed weight (g)" · "Saved: price, stock, packed weight." · "Couldn't save these just now. Your numbers are kept — try again."

**Same as**
- **Same as…** · "Copy answers from" · "Your latest {category}: {name}" · "Search your products" · "Copy these {k} answers from {name}?" · "It doesn't have {facts}." · "This replaces {k} answers you gave: {facts}." · "{name} is a {category}; {k} of its answers fit." · "None of {name}'s answers fit a {category}." · **Copy answers** · "Copied {k} answers from {name}." · "No other {category} yet. Answer these here." · "Couldn't copy just now. Try again."

**Ready and marketplaces**
- "That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready." · **Put on sale** · "{n} things we wrote for you haven't been checked." · "This is already on sale."
- "Optional: {marketplace} also asks for {facts}. Answer now, or any time later." · **Answer now** · "Later" · "It's on sale on Bhendi-Bazaar.Com. To sell it on {marketplaces} too, it needs {n} more answers. It stays on sale here whatever you choose." · "For the marketplaces" · "asked by {marketplace}" · "Ready for {marketplace} once saved." · **Save and send to {marketplace}** · "Saved. Sending to {marketplace} — any problem shows on this product." · "Saved. {marketplace} will be ticked when you put it on sale." · "Saved. {marketplace} couldn't be reached — we'll try again." · "Selling on marketplaces needs the Channels plan." · "Sending…"
- Brand answers "{shop name}" · "No brand" · "Other" · hint "Never guessed for you: choose your shop's name, or no brand." · barcode hint "The number under the stripes on the tag or box. Handmade items without one can still be listed."

**Save problems**
- "Not sent yet" · "Sending…" · "{who} changed {field} to {value} {when}. Which should it be?" · "This was put on sale on another device. Your waiting answers will change it for buyers — send them?" · **Send** · "Discard" · refusals as listing-drafts

**Row and remove**
- Row menu **Chat** · admin **Chat for shop** · remove sheet adds "Its chat goes too."

## Decisions this UX raised
Logged in [decisions.md](decisions.md) as Q9–Q16.

## Sign-off
Signed off by owner, 2026-12-13 — all seven ai-listing parts together (next-steps.md, Stage 1).
