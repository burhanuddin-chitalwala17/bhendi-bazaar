# UX — ai-listing/bulk-photo-drop

- **Status:** Signed off
- **Verified:** 2026-12-13
- **Prototype:** the programme's, signed off (programme Q43): https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN ·
  source [../prototype/](../prototype/). Screens this part uses: **15 · Add many products**
  (`BulkPick.dc.html`), **16 · Check the groups** (`BulkGroups.dc.html`), **17 · The queue, answered
  across products** (`BulkQueue.dc.html`), **18 · Put a selection on sale** (`BulkSale.dc.html`),
  **1 · Products and drafts** (`Main.dc.html`, the "from batch of" row). No new screen was drawn.
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [../decisions.md](../decisions.md),
  [../hld.md](../hld.md) D2, D6, D7, D9, D11, [../listing-drafts/ux.md](../listing-drafts/ux.md),
  [../ai-listing-assist/ux.md](../ai-listing-assist/ux.md), today's spreadsheet wizard
  (`src/components/bulk-upload/`)

> Phone first (~360px). A batch is one sitting's work: pick, check the groups, answer across
> products, put the ready ones on sale. Every step keeps what came before it: a photo is never lost,
> a group is never lost, a draft is never lost (programme Q16, Q45). The **question card** drawn here
> is the one listing-chat reuses. Words: **draft**, **suggestion**, **Put on sale**,
> **Bhendi-Bazaar.Com** (programme Q34). Nothing is greyed out.

## Screens
| # | Screen | Route | Reached by | Serves | Prototype |
|---|---|---|---|---|---|
| B1 | "Add many products" | `/org/[orgId]/products/photos` (new) | Products header; Drafts' batch line; home | R1, R2, R13 | 15 |
| B2 | Sorting | Same route, while grouping runs | Sort into products | R3, R11, R12 | 15 (its progress) |
| B3 | Check the groups | Same route | Grouping done | R3, R4, R11 | 16 |
| B4 | The queue | Same route, once drafts exist | Make {n} drafts; any later visit | R5–R9, R12, R13 | 17 |
| B5 | Question card, across products | In B4 | A question asked of several products | R7, R8 | 17 |
| B6 | Price for a selection | Sheet over B4 | "Same price for all" in a price card | R8 | 17 (card), 6 (the confirmation's shape) |
| B7 | Put a selection on sale | Sheet over B4, then its result | "Put {n} on sale" | R10 | 18 |
| B8 | "Close this batch?" | Sheet over B4 | Queue menu → Close batch | R13 | — (a `HandoffSheet`) |
| B9 | Batch line in Drafts and home | Products → Drafts (top); home "Needs you now" | — | R13, R14 | 1 |

Opening a product from the queue uses listing-drafts' form (or, once listing-chat is built, the chat
or the form, whichever the seller last chose);
**Back to batch** returns to B4 at the same row (R9).

## Journeys
1. **A gallery becomes drafts (A1–A5).** Products → **Add many products** → B1: "Pick up to 50
   photos…" → picks 30 → "30 photos chosen · about 15 MB of data" → **Sort into products** →
   uploads one by one, "Uploading 12 of 30" → B2 "Sorting your photos into products…" → B3 "We
   found 9 products": a kurta family with 3 colours, a dupatta, a potli bag, "+ 4 more products",
   "Not sure · 2 photos" → moves a photo from Not sure into the dupatta → **Make 9 drafts** → B4:
   rows appear one by one, "Writing…" then "Ready" or "Needs 2".
2. **Answer once for many (A6).** B4 → card "Fabric — asked of 5 products", all five ticked → unticks
   the palazzo → taps **Cotton** → **Apply to these 4** → "Fabric: Cotton — changed 4 products ·
   Undo" → **Undo** restores all four.
3. **One price for the colours (A7).** Price card for the kurta family → **Same price for all** →
   types 899 → B6 "₹899 each for Green, Blue and Maroon?" → **Yes, ₹899 each** → each row shows
   ₹899; nothing is put on sale.
4. **Put the ready ones on sale (A8).** B4 → **Put ready ones on sale** (ticks the 6 ready; the seller
   also ticks 3 that aren't) → B7 "Put 6 products on sale?", counts per channel, "3 that still
   need something stay in the queue." → **Put 6 on sale** → "6 on sale · 3 still need something" →
   **Finish the other 3** returns to B4 with them listed and what each needs.
5. **Leave and come back (A3, A11, A12).** Closes the app at photo 12 → reopens → B1 shows
   "Uploading 13 of 30" and carries on. Later, Products → **Add many products** opens the open
   batch, not a new one. In B4, taps a row → the form → **Back to batch** → B4 at that row.
6. **It goes wrong (A9, A10).** Grouping fails → B3 says "We couldn't sort these. Every photo is in
   one group — sort them yourself." One product's suggestion fails → its row "Write it yourself ·
   we couldn't", its questions still show. Three left of the month → 9 drafts, 3 with suggestions;
   the queue says "6 have no suggestion: this month's suggestions are used — more from 1 January. Their
   questions still work."

## State matrix — B1 "Add many products"
| State | What the person sees | Action |
|---|---|---|
| First use | Title "Add many products"; "Pick up to 50 photos. We'll sort them into products — up to 20 — and write each one for you to check."; **Choose photos** · Take photos | Choose photos |
| Empty | Nothing picked: tapping Sort into products says "Choose some photos first." | Choose photos |
| Loading | Reading the picked photos (sizes, thumbnails): the grid fills as each is read | — |
| Partial | Some uploaded, some failing: each tile "Uploaded", "Uploading", "Waiting" or "Couldn't upload · Try again"; the line "Uploading 12 of 30 · 1 couldn't upload". Sort into products with some failed: "{f} photos couldn't upload. Sort the {k} that did, or try them again?" | **Sort the {k}** · Try again |
| Success | "30 photos chosen · About 15 MB of data", grid with "+{n} more"; "Photos are made smaller on your phone first. They upload one by one, and carry on if you leave this screen or close the app." → Sort into products → upload, then B2 | **Sort into products** |
| Retryable error | Offline: "Waiting for a connection — {n} of 30 uploaded. We'll carry on when you're back." | — |
| Terminal error | A file that isn't a photo: "{file} isn't a photo, so we left it out." | — |
| Refused | Over 50: "You picked 60. We kept the first 50 — add the rest in your next batch." Feature off or a limit already reached: the screen still works and says "Sorting and writing are paused: {reason}. You can still make drafts from these photos and sort them yourself." (R12) | Sort into products |
| Stale | A batch already open (Q1): the batch opens at its stage (Q12), with "You have a batch open — finish or close it to start another." Opened on another device while the phone uploads: "Uploading on your phone · {i} of {n}", the rest of the batch read-only until sorting. Photos picked on a phone that no longer has them (app data cleared): "{f} photos are only on the phone they were picked on. Choose them again, or carry on without them." | Choose again · Carry on |
| Long content | File names never shown; tiles only | — |
| Many items | 50 tiles: the grid shows 12 and "+{n} more"; tapping opens the full grid | — |
| Slow | Upload over a slow network: per-photo progress, "About {n} minutes left" after the first five | — |
| Phone / tablet / desktop | Phone: one column, sticky primary at the bottom. `md:` grid of 4. `lg:` grid of 6, drag-and-drop of photos onto the page as well as the picker | — |

The prototype's line "Sorting and writing count towards your 150 products a month." shows under
the primary (programme Q29).

## State matrix — B2 Sorting
| State | What the person sees | Action |
|---|---|---|
| First use / Loading | "Sorting your photos into products…" · "Usually a few minutes. You can leave — we'll keep going, and it's on your home when it's done." | Back to products |
| Empty | n/a — sorting starts only with photos uploaded | — |
| Partial | n/a — sorting returns all groups at once (B3) | — |
| Success | B3 opens; if the seller left, home shows "Your photos are sorted — check the groups" (or, when it failed, "We couldn't sort your photos — sort them yourself") | Check the groups |
| Retryable error | The service failed: B3 with every photo in one group (R11), with **Try sorting again** once (another call, counted); after that, sorting by hand | Try sorting again |
| Terminal error | n/a — a failure always falls back to sorting by hand | — |
| Refused | A limit reached: B3 with every photo in one group and "Sorting is paused: {reason}. Sort them yourself below." | — |
| Stale | The worker is down: "Waiting to start · {age}" (hld.md failure modes); after 30 minutes "Taking longer than usual. Sort them yourself now?" with **Sort them myself** | Sort them myself |
| Long content / Many items | n/a — one line of status | — |
| Slow | Past 5 minutes: "Still sorting — it's busy right now." | — |
| Phone / tablet / desktop | Same status card at every size | — |

## State matrix — B3 Check the groups
| State | What the person sees | Action |
|---|---|---|
| First use | "We found {n} products" · "Check each group is one product. Drag a photo to move it; nothing is made until you tap Make drafts." Each group: photos, a label, a family tag "Family · 3 colours" with a colour name per photo, Split / Remove | Make {n} drafts |
| Empty | Every photo removed: "No photos left. Choose photos to start again." | Choose photos |
| Loading | n/a — B2 covers it | — |
| Partial | Some photos placed, some not: "Not sure · {n} photos" at the bottom, with **Make a product** and **Move to a group** (R3) | Move to a group |
| Success | Make {n} drafts → B4; a draft per group, family members as one family | — |
| Retryable error | Make drafts failed: "Couldn't make the drafts just now. Your groups are kept. Try again." | Try again |
| Terminal error | n/a — any grouping can be made into drafts | — |
| Refused | More than 20 products (each colour of a family is a product): "A batch makes up to 20 products. Join some groups, or remove some for your next batch." (programme Q14) | — |
| Stale | Returning later: the groups exactly as left (kept on the server) | — |
| Long content | A label is one line and ends in "…"; it is only for sorting, and the draft's name comes from its suggestion or the seller | — |
| Many items | 20 groups: list of groups, 4 photos each, "+{n}" on a group with more | — |
| Slow | Make drafts over 3 s: button busy; drafts then appear in B4 one by one | — |
| Phone / tablet / desktop | Phone: tap a photo, then **Move to…** picks the group (drag is a bonus, never the only way). `md:` two columns of groups. `lg:` three, drag between them | — |

Groups are fixed once drafts are made: photos then change in each product's form. Group actions: Move to… · Join with… · Split · Remove photo · Remove group · Make a product (from
Not sure) · "Not the same design" on a family (splits it into separate products).

## State matrix — B4 The queue
| State | What the person sees | Action |
|---|---|---|
| First use | Header "Batch of {d MMM} · {n} products", summary "{r} ready · {m} need something · {w} writing" (waiting counts as writing; "write it yourself" and "no suggestion" count as needing something, so the three add up); question cards (B5) above the rows | Answer a card |
| Empty | Every product put on sale or removed: "All done — this batch is finished." and it closes itself (R13) | Back to products |
| Loading | Rows appear as each draft is made: "Waiting", then "Writing…" | — |
| Partial | Rows in every state at once; the summary counts match the rows (A5) | — |
| Success | A row "Ready" with its photo and name; ticked for Put ready ones on sale | Put ready ones on sale |
| Retryable error | A row's suggestion failed: "Write it yourself · we couldn't" with **Try again** on the row; its questions still show (R11) | Try again |
| Terminal error | n/a — a failed suggestion is still a draft to finish by hand | — |
| Refused | A limit reached part-way: banner "{n} have no suggestion: {reason}. Their questions still work." and those rows read "No suggestion" (R12). Sticky "Put {n} on sale" with nothing ticked: "Tick the products to put on sale." | — |
| Stale | Background reads at a modest interval (hld.md D7) while open; a row whose draft changed elsewhere shows its new state on the next read: put on sale from its own form, it reads "On sale" and leaves the count; removed from Drafts, it goes. Nothing shows an age except "Waiting · {age}" when the worker is down. The last product leaving while the seller is in a product's form: **Back to batch** reads "Back to products", and the batch is finished | — |
| Long content | Row name ends in "…" after one line; "needs" lists the first two then "+{n}" | — |
| Many items | 20 rows: filter chips "All · Ready · Needs something · Writing" | Filter |
| Slow | Writing past 2 minutes for a row: "Still writing…"; the seller can open it and fill it themselves meanwhile | Open |
| Phone / tablet / desktop | Phone: cards then rows, sticky "Put {n} on sale". `md:` rows as a table. `lg:` the queue beside the opened product | — |

Row states: "Waiting" · "Writing…" · "Needs {n} · {first two}" · "Ready" · "Write it yourself · we
couldn't" · "No suggestion". Rows have ticks; ready ones are ticked when the seller taps **Put
ready ones on sale**, and any row can be ticked or unticked (R10).

## State matrix — B5 Question card, across products
| State | What the person sees | Action |
|---|---|---|
| First use | "{Fact} — asked of {n} products", each product ticked, the permitted answers as chips, "Not sure" and "Other"; a question allowing several answers says "Pick all that apply"; **Apply to these {n}** | Apply |
| Empty | Apply with no answer picked: "Pick an answer first." With nothing ticked: "Tick at least one product." (never a dead button, ADR-0053) | Pick |
| Loading | n/a — questions come from readiness, computed inline (hld.md D9) | — |
| Partial | Some unticked: "Apply to these {k}". A product whose draft is still being written joins the list, ticked, when its draft appears | Apply |
| Success | "{Fact}: {answer} — changed {k} products · Undo"; those rows update. "Not sure" writes nothing to the products and takes the question off the queue for them; it stays open on each product | Undo |
| Retryable error | "Couldn't save that answer just now. Try again." — nothing changed | Try again |
| Terminal error | "Other" that fits none of the answers: "We couldn't match that to {fact}. Pick one of these, or say it another way." ("Other" is read by the AI, a call under programme Q17; when suggestions are paused: "Suggestions are paused, so we can't read typed answers right now — pick one of these.") | Pick |
| Refused | One product changed elsewhere meanwhile: applied to the others, and "Not applied to {name}: it was changed on another device." | Open |
| Stale | Products answered elsewhere drop out of the card's list; a card with none left goes | — |
| Long content | Up to 5 product names, then "+{n} more" which expands | — |
| Many items | Many answers (colours): chips wrap; more than 12 → a search box above them. Many cards: three show, in readiness order (Bhendi-Bazaar.Com's needs, then the type's, then marketplaces'), then "More questions ({n})" | More questions |
| Slow | Apply over 3 s: button busy | — |
| Phone / tablet / desktop | Same card at every size; on `lg:` cards sit above the table | — |

Undo (Q10) is offered until the next answer is applied or the seller leaves the queue: "Undone —
{k} products back as they were." If one was changed since, or put on sale: "Undone for {j}. {name}
wasn't changed back: it was changed since."

**This card and listing-chat's.** Both show a question's permitted answers as chips, with "Not
sure" and "Other", one or several answers, and the same read-back of a typed answer. They differ on
purpose: here one question is asked across ticked products and applied at once, with Undo; the chat
asks one product's questions one at a time, with dots, Back and Next, a review list and Save answers
(listing-chat Q1). A question asked of only one product is not carded here; it is asked on that
product.

## State matrix — B6 Price for a selection
| State | What the person sees | Action |
|---|---|---|
| First use | Card "Price — asked of {n} products", ticked by default for the products of one family, else for every product needing a price: **Same price for all** or **Each its own** (a ₹ box per product, each confirmed as on one product). Same price: a ₹ box, then the sheet "₹{x} each for {names}?" | **Yes, ₹{x} each** · Change |
| Empty | Empty box: "Type the price in rupees, like 899." | — |
| Loading | n/a — nothing to load; the card is already on screen | — |
| Partial | Some products changed meanwhile: "₹{x} set on {k}. Not on {name}: it was changed on another device." | Open |
| Success | Each row shows ₹{x}; nothing goes on sale (A7) | — |
| Retryable error | "Couldn't save the price just now. Try again." | Try again |
| Terminal error | Unreadable: "We couldn't read this price. Type it in rupees, like 899." | — |
| Refused | Far outside the category's usual range: "₹{x} is unusual for {category}. Type it again to be sure." (programme Q18) | **Type again** |
| Stale | A product priced elsewhere since the card showed drops out; the sheet names only those it will change | — |
| Long content | Names listed to three, then "and {n} more" | — |
| Many items | Up to 20 products in one price | — |
| Slow | Busy button | — |
| Phone / tablet / desktop | Phone bottom sheet; `md:` up a centred dialog | — |

Stock and packed weight use the same card and sheet: "{n} in stock at {location} for each?" ·
"{g} g packed, each?" (R8, Q15); a shop with several locations is first asked "Where are they
kept?" once for the selection. MRP likewise.

## State matrix — B7 Put a selection on sale
| State | What the person sees | Action |
|---|---|---|
| First use | "Put {k} products on sale?" · "Each goes on sale on Bhendi-Bazaar.Com, and on the marketplaces it's ready for." Counts: "Bhendi-Bazaar.Com · {k} products", "Amazon · {a} products" — Amazon is the only marketplace counted today, since only its listings can be made from here (sale-preview Q7; prototype 18's Flipkart count was shape) · "{m} that still need something stay in the queue." · "Prices: ₹899 each for the 3 kurta colours, as you confirmed." A shop without the Channels plan: its marketplaces read "Amazon · needs the Channels plan", explained on tap (sale-preview Q3) | **Put {k} on sale** · Not yet |
| Empty | None ticked is ready: "None of these is ready yet. Each still needs something — open one to finish it." Nothing ticked at all: "Tick the products to put on sale." | Not yet |
| Loading | Put {k} on sale busy | — |
| Partial | Short of the minimum: "{k} on sale · {m} still need something" · "They're on Bhendi-Bazaar.Com now. Marketplaces are being sent; any problem shows on that product." Each product is its own Put on sale (listing-drafts), so some can fail on their own: "{k} on sale · {f} couldn't be put on sale just now" with **Try again for these {f}** (Q16) | **Finish the other {m}** · Try again for these {f} |
| Success | All went: "{k} on sale" and the same line | Back to products |
| Retryable error | Nothing went on sale (no connection, the server down): "Couldn't put them on sale just now. Nothing changed. Try again." | Try again |
| Terminal error | n/a — products short of the minimum are left in the queue, never failed | — |
| Refused | A product changed elsewhere since the queue was read: it stays in the queue, "Changed on another device — check it." | Open |
| Stale | Counts are re-read when the sheet opens | — |
| Long content | n/a — counts, not names | — |
| Many items | 20 products: counts per channel only, no list (sale-preview R10) | — |
| Slow | Over 3 s: "Putting {k} on sale…" | — |
| Phone / tablet / desktop | Phone bottom sheet; `md:` up a centred dialog | — |

Marketplace sending after the sale follows today's per-product "Put on Amazon" states; sale-preview
adds its own states on each product.

## State matrix — B8 "Close this batch?"
Close is in the batch menu at every stage, B1 to B4.

| State | What the person sees | Action |
|---|---|---|
| First use | "Close this batch?" · "Its {n} drafts stay in Drafts. Photos you didn't use stay in your library." | **Close batch** · Keep it open |
| Empty | Closed before any draft: "Close this batch? Its photos stay in your library; no drafts were made." | Close batch |
| Loading | Close batch busy | — |
| Partial | Closing while photos upload or drafts are being made: "Photos still uploading stop here. Drafts already made stay in Drafts; any still being made are finished first." | Close batch |
| Success | Toast "Batch closed"; Products, Drafts tab | — |
| Retryable error | "Couldn't close it just now. Try again." | Try again |
| Terminal error | n/a — a batch can always be closed (R13) | — |
| Refused | n/a — any member who may add products may close it (listing-drafts Q6) | — |
| Stale | Already closed on another device: treated as success, toast "Batch closed" | — |
| Long content / Many items | n/a — a count in one sentence | — |
| Slow | Busy button past 3 s | — |
| Phone / tablet / desktop | Phone bottom sheet; `md:` up a centred dialog | — |

## State matrix — B9 Batch line in Drafts and home
| State | What the person sees | Action |
|---|---|---|
| First use | The first batch's line appears as soon as photos start uploading: "Batch of {d MMM} · uploading" | Open batch |
| Empty | No open batch: no line | — |
| Loading | With the Drafts list or the home (listing-drafts S1, S7 skeletons) | — |
| Partial | n/a — one line, whole or not shown | — |
| Success | Drafts tab, above the rows: "Batch of {d MMM} · {n} to finish" → the batch at its stage. Each of its drafts' rows also says "from batch of {d MMM}" (R14). Home "Needs you now": "Your batch of {d MMM} · {n} to finish", or "Your photos are sorted — check the groups", or "We couldn't sort your photos — sort them yourself" | **Open batch** |
| Retryable error | The list's own error (listing-drafts S1) | Try again |
| Terminal error / Refused | n/a — a line pointing at the batch; nothing to correct or refuse | — |
| Stale | Refreshed with its page | — |
| Long content | n/a — a date and a count | — |
| Many items | n/a — one open batch (Q1) | — |
| Slow | Skeleton | — |
| Phone / tablet / desktop | Full width above the rows at every size | — |

**No UI in this part, by design:** R15 and A13 (batch active minutes, products made and put on
sale, spend), read in the saved query only.

## Changes after sign-off (TRD review, 2026-12-13 — accepted by the owner with the TRD, 2026-12-14)
These change words the owner signed off; the owner accepted them with the TRD on 2026-12-14.
- **B7 until sale-preview is built (Q18).** First use: "Put {k} products on sale?" · "Each goes on
  sale on Bhendi-Bazaar.Com." with the one count "Bhendi-Bazaar.Com · {k} products" and no marketplace
  rows. Partial and Success: "They're on Bhendi-Bazaar.Com now." without "Marketplaces are being sent;
  any problem shows on that product." Every other B7 word is unchanged. sale-preview restores the
  signed-off words when it adds per-channel publish (sale-preview Q15).
- **B1's count line (Q19).** "Sorting and writing count towards your 150 products a month." becomes
  "Writing them counts towards your 150 products a month."

## Copy deck
- Products header: **Add a product** · **Add many products** (photos) · the spreadsheet as "Upload a spreadsheet" (Q11)
- B1 also: "Upload a spreadsheet" (a link under the primary, Q11) · tiles "Uploaded" · "Uploading" · "Waiting" · "Couldn't upload · Try again" · "{f} photos couldn't upload. Sort the {k} that did, or try them again?" · **Sort the {k}** · "Uploading on your phone · {i} of {n}" · "{f} photos are only on the phone they were picked on. Choose them again, or carry on without them." · "Choose again" · "Carry on"
- B1: "Add many products" · "Pick up to 50 photos. We'll sort them into products — up to 20 — and write each one for you to check." · **Choose photos** · "Take photos" · "{n} photos chosen" · "About {n} MB of data" · "+{n} more" · "Photos are made smaller on your phone first. They upload one by one, and carry on if you leave this screen or close the app." · "Uploading {i} of {n}" · "{n} couldn't upload" · "About {n} minutes left" · "Sorting and writing count towards your 150 products a month." · **Sort into products**
- B1 refusals: "Choose some photos first." · "You picked {n}. We kept the first 50 — add the rest in your next batch." · "{file} isn't a photo, so we left it out." · "Waiting for a connection — {i} of {n} uploaded. We'll carry on when you're back." · "Sorting and writing are paused: {reason}. You can still make drafts from these photos and sort them yourself." · "You have a batch open — finish or close it to start another."
- Reasons: "today's 50 are used — more from midnight" · "this month's suggestions are used — more from 1 {month}" · "suggestions are paused until 1 {month}" · "they aren't available right now"
- B2: "Sorting your photos into products…" · "Usually a few minutes. You can leave — we'll keep going, and it's on your home when it's done." · "Still sorting — it's busy right now." · "Waiting to start · {age}" · "Taking longer than usual. Sort them yourself now?" · **Sort them myself** · **Try sorting again** · "We couldn't sort your photos — sort them yourself" · "Your photos are sorted — check the groups"
- B3: "We found {n} products" · "Check each group is one product. Drag a photo to move it; nothing is made until you tap Make drafts." · "Family · {n} colours" · "Not the same design" · "Split" · "Remove photo" · "Remove group" · "Move to…" · "Join with…" · "Not sure · {n} photos" · **Make a product** · **Move to a group** · **Make {n} drafts** · "We couldn't sort these. Every photo is in one group — sort them yourself." · "Sorting is paused: {reason}. Sort them yourself below." · "A batch makes up to 20 products. Join some groups, or remove some for your next batch." · "No photos left. Choose photos to start again." · "Couldn't make the drafts just now. Your groups are kept. Try again."
- B4: "Batch of {d MMM} · {n} products" · "{r} ready · {m} need something · {w} writing" · "Waiting" · "Writing…" · "Still writing…" · "Needs {n}" · "Ready" · "Needs {n} · {first two}" · "Untitled" · "Waiting · {age}" · "On sale" · "Write it yourself · we couldn't" · "No suggestion" · "Tick the products to put on sale." · "{n} have no suggestion: {reason}. Their questions still work." · "All · Ready · Needs something · Writing" · **Put ready ones on sale** · "Put {n} on sale" · "All done — this batch is finished." · **Back to batch** · menu "Close batch"
- B5: "{Fact} — asked of {n} products" · "Not sure" · "Other" · "Pick all that apply" · "Pick an answer first." · "Tick at least one product." · "More questions ({n})" · "We couldn't match that to {fact}. Pick one of these, or say it another way." · "Suggestions are paused, so we can't read typed answers right now — pick one of these." · **Apply to these {n}** · "Undone for {j}. {name} wasn't changed back: it was changed since." · "{Fact}: {answer} — changed {k} products" · **Undo** · "Undone — {k} products back as they were." · "Couldn't save that answer just now. Try again." · "Not applied to {name}: it was changed on another device."
- B6: "Price — asked of {n} products" · **Same price for all** · "Each its own" · "₹{x} each for {names}?" · **Yes, ₹{x} each** · "Change" · "Type the price in rupees, like 899." · **Type again** · "₹{x} set on {k}. Not on {name}: it was changed on another device." · "Where are they kept?" · "We couldn't read this price. Type it in rupees, like 899." · "₹{x} is unusual for {category}. Type it again to be sure." · "{n} in stock at {location} for each?" · "{g} g packed, each?"
- B7: "Put {k} products on sale?" · "Each goes on sale on Bhendi-Bazaar.Com, and on the marketplaces it's ready for." · "{channel} · {n} products" · "{m} that still need something stay in the queue." · "Prices: ₹{x} each for the {n} {name} colours, as you confirmed." · **Put {k} on sale** · "Not yet" · "{k} on sale · {m} still need something" · "They're on Bhendi-Bazaar.Com now. Marketplaces are being sent; any problem shows on that product." · **Finish the other {m}** · "Back to products" · "None of these is ready yet. Each still needs something — open one to finish it." · "Couldn't put them on sale just now. Nothing changed. Try again." · "Changed on another device — check it." · "Putting {k} on sale…" · "{k} on sale · {f} couldn't be put on sale just now" · **Try again for these {f}** · "Tick the products to put on sale." · "{marketplace} · needs the Channels plan"
- B8: "Close this batch?" · "Its {n} drafts stay in Drafts. Photos you didn't use stay in your library." · **Close batch** · "Keep it open" · toast "Batch closed" · "Close this batch? Its photos stay in your library; no drafts were made." · "Photos still uploading stop here. Drafts already made stay in Drafts; any still being made are finished first."
- B9: "Batch of {d MMM} · uploading" · **Open batch** · "Batch of {d MMM} · {n} to finish" · "Your batch of {d MMM} · {n} to finish"

## Decisions this UX raised
Logged in [decisions.md](decisions.md) as Q11–Q16.

## Sign-off
Signed off by owner, 2026-12-13 — all seven ai-listing parts together (next-steps.md, Stage 1).
