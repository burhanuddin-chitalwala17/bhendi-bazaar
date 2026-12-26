# ai-listing — acceptance report (build finished)

- **Verified:** 2026-12-26
- **Branch:** `ccr-4b1a676a-hyk21k` at the merge of all 45 units (b8ae77a8). Nothing is pushed.
- **Removed:** with the build docs, once the owner has walked it and each part is Implemented.

> Written for the owner, to walk on a phone, not to read as a diff (`/bb-build` step 3).
> Every A id of every part has a row. Every screen of every ux.md has a row in section 3 of its part.
> A test is named only where its name carries the id. Where none does, the row says so.

## What was built
| Part | Units | One line |
|---|---|---|
| listing-drafts | 11 | A new product is a draft, saved as you go, invisible and unsellable until Put on sale; Drafts tab, "Almost there", Remove, home line |
| ai-listing-assist | 7 | "Write it for me": photos and notes become a suggested name, description, key points and category, with limits, marks and the admin switch |
| bulk-photo-drop | 6 | "Add many products": up to 50 photos sorted into groups, drafts made, questions answered across products, put on sale together |
| listing-chat | 6 | Add a product as a chat: cards, typed answers read in five languages, numbers, Same as, ready message |
| sale-preview | 6 | Ready card, buyer preview, "Where it will sell", Put on sale to chosen marketplaces, On sale now, "Where it's selling" |
| voice-input | 4 | A microphone in the notes box, chat and question cards; spoken notes written out, numbers read back |
| video-input | 5 | "Add a video instead": read in the background, words and four frames offered, used as a suggestion |

## The honest state
- **There is no preview URL.** Nothing is pushed or deployed. The owner pushes the two branches `ccr-4b1a676a-hyk21k` and `ai-listing-build` by hand, then opens a preview of the branch, or runs it locally with the usual env and a signed-in shop.
- **No screen has been seen.** The build sandbox has no sign-in session, so no UI unit was viewed in a real browser or on a phone. Every screen is covered by jsdom tests only. The phone walk is the owner's.
- **Final results on the feature branch:** typecheck and boundary lint clean; 4977 unit tests pass; 1157 integration tests pass and 47 fail.
- **The 47 failures share one known cause, unrelated to this work:** the `Notice` table is missing in the local test database. They are the parcel, refund, courier and jobs-enqueue suites.
- **How to read the proof column:** a test file and the start of the test name that carries the id. "+n" means n more tests carry it. "no test names this id" means exactly that. "owner-run" or "verified manually: owner" means the TRD makes it a manual check.
- **Widths:** the TRDs say verify at phone 360 (and 390), tablet 768, desktop 1280. Server-only ids say "any".
- **Section 3 of each part** has one row per screen (a screen is one state matrix). The cell "force it" gives the hard states inside it. The 13 matrix rows of each screen are in that ux.md; a row marked n/a there is not repeated here.

---

## 1. listing-drafts (11 units)
Routes: Products at `/org/<shop>/products`, Drafts at `?shelf=drafts`, a new product at `/org/<shop>/products/new`, a product at `/org/<shop>/products/<id>/edit`.

### 1a. Acceptance (A1 to A17)
| Id | Do this, see this | Proof | Where |
|---|---|---|---|
| A1 | Add two photos and a name on the phone, close the app, open the shop on a computer: the draft is under Drafts with both photos | product-drafts-commands: "a draft made by the first change has no slug and no weight" (+ A3); draft-form: "a draft opens at the step the seller last left" ; verified manually: owner (phone then computer) | phone 360, then desktop 1280 |
| A2 | A draft is not in search, category, store, by address, feed or siblings; cannot go to cart, wishlist, offer, auction or a listing; a hand-made cart line is refused | product-drafts-reads: "a draft is not found in search, its category, the shop's store"; product-drafts-attach: "an offer cannot target a draft" (+2); product-drafts-checkout: "the sale gate refuses a draft" (+4); product-visibility: "gives every read a class" | any |
| A3 | No weight: Put on sale lists "Packed weight", goes to that step, stays a draft; a new draft's weight is empty | product-drafts-commands: "Put on sale with no weight lists it, stays a draft" ; draft-form: "with weight missing it lists Packed weight, opens that step" | phone 360 |
| A4 | Everything present: it goes on sale, shows in category and search, address from the name then, price history starts | product-drafts-commands: "a complete draft goes on sale with a slug from the name it has now" | any |
| A5 | Stock zero: Put on sale says it will show as out of stock, and works | product-drafts-commands: "zero stock goes on sale, and shows as out of stock"; draft-form: "with stock at zero it says so on the success screen" | phone 360 |
| A6 | Rename a draft 3 times, change price 5 times: one address from the last name, one price-history entry | product-drafts-commands: "three renames and five price changes give one address and one price entry" | any |
| A7 | Remove asks first, leaves Drafts, photos stay in the library, the record and team history stay; no Archive on a draft, no way back to draft | product-drafts-commands: "removing a draft asks nothing of its photographs" (+1); product-measure: "a draft removed after qualifying keeps its record"; product-team-history: "the shop reads the team's save" | phone 360 |
| A8 | Editing a product on sale saves on the first save, as today | draft-form: "editing a product on sale makes no draft call" (+1); product-form-edit: "disables nothing anywhere in the edit form"; verified manually: owner | phone 360, desktop 1280 |
| A9 | A draft the team made shows under Drafts; the team's Put on sale shows in history like a team edit | product-drafts-commands: "the team's draft is a draft the shop sees" | any |
| A10 | Open "Copy from" and leave: no draft; change one field: a draft with the copied description, category, answers, flags and no photos | product-drafts-commands: "a request that carries only how the draft was made makes nothing" and "one change on a copy makes a draft" ; draft-form: "says 'Saved as you go once you start'" | phone 360 |
| A11 | 4 active minutes by the 30-second rule are recorded, with "form"; a removed qualified draft records its removal | product-measure (integration): "a draft's seconds add up across saves" (+2); use-active-seconds: "counts the 30 seconds after an input and then stops" (+3) | any |
| A12 | A product on sale before the release with no weight, description or stock row stays on sale and saves | product-drafts-release-n: "a product from before the release with no weight, description or stock stays on sale and saves" | any |
| A13 | A complete spreadsheet row is on sale; an update by SKU to a draft leaves it a draft; a marketplace import is on sale as today | product-drafts-release-n: "a complete spreadsheet row is on sale after upload" (+1); product-drafts-attach: "a sheet row with a draft's SKU fills the draft and leaves it a draft" | any |
| A14 | Offline: a typed description and a photo show "Not saved yet" and save on return; a SKU already used shows its reason at the SKU | draft-form: "offline, typing shows 'Not saved yet'", "a photo added offline is 'Waiting to upload'", "the reason shows at the SKU"; product-drafts-commands: "a SKU the shop already uses is that field's error"; verified manually: owner on a throttled connection | phone 360 |
| A15 | Two phones edit one draft: the second save shows who changed it and when, with its own changes put back | product-drafts-commands: "a save from an older version is refused naming who changed it" (+2); draft-form: "a stale save shows who changed it and when" | phone 360 |
| A16 | Home says "3 drafts to finish"; a Drafts row says "2 things left"; the shop's product count shows drafts apart; the store never counts them | product-drafts-shelf (integration): "R8, A16: shelf counts and stats split drafts"; drafts-shelf: "A16: a draft with a photo, a name and a category" (+3) | phone 360 |
| A17 | An old unsaved product is offered once and becomes a draft; with one draft and nothing on sale "add a product" is not done, after Put on sale it is | drafts-shelf: "A17, R18: with only drafts, 'Add your first product' stays open" (+7) | phone 360 |

### 1b. Screens (ux.md S1 to S9)
| Screen | How to reach it | Force it |
|---|---|---|
| S1 Drafts tab | Products, then Drafts, or the home line "drafts to finish" | Empty: a shop with no drafts. Error: airplane mode then reload. Stale: change a draft on a second phone, then come back to this tab (it re-reads at most every 30 seconds) |
| S2 Form on a draft (save line) | Add a product, type one field, wait 3 seconds: "Draft saved just now" | Offline: airplane mode and type ("Not saved yet"). Conflict: edit the same draft on two phones. Refused value: a SKU the shop already uses |
| S3 "Almost there" sheet | Put on sale with something missing (no weight) | No pickup address: remove the shop's address then Put on sale with no stock row |
| S4 On sale now | Put on sale with everything present | Zero stock: leave stock at 0. Already on sale: put on sale from a second phone. Slow: throttle to 3G |
| S5 "Remove this draft?" sheet | A draft's row or page: Remove draft | Refused: put it on sale on a second phone first |
| S6 A draft's own page | Tap a draft's name in Drafts | Unknown id, or another shop's id: a real 404 that says "This product no longer exists." with Back to products |
| S7 Shop home | `/org/<shop>`: "n drafts to finish", "n on sale · m drafts", setup list | Setup step "Add your first product" stays open with only drafts |
| S8 "Carry on?" notice | Needs an old unsaved product on the device from before the release | "Add photos" shows when its photos were device-only and opens the new draft on Photos. A member who may not add products (the server's one rule, passed down by the org layout) never sees the notice; the server still refuses a tap (403) and the notice then goes too (listing-drafts Q44). The kept copy is per shop; one under the old device-wide key is moved to the first shop that opens it |
| S9 Team form | `/admin/orgs/<shop>/products/new`, `/admin/products/<id>/edit`; admin products list `?shelf=` | A draft opened from the support view redirects to the team form |

---

## 2. ai-listing-assist (7 units)
Where: the "What it is" step of `/org/<shop>/products/new` and `/org/<shop>/products/<id>/edit`.

### 2a. Acceptance (A1 to A17)
| Id | Do this, see this | Proof | Where |
|---|---|---|---|
| A1 | In 60 runs no suggestion invents a material, size, brand or claim; notes facts all appear; at most five key points; short plain sentences | owner-run: `npm run assist:eval -- --yes` on the 20-product set. No test names this id for the writing quality; assist-eval "flags a claim word the notes do not hold" covers the flags only | any |
| A2 | The same 20 with notes in Hindi, Gujarati, Urdu, Hinglish meet A1 in English | owner-run, with someone who reads each language. No test names this id | any |
| A3 | A typed name is not replaced; the suggestion is offered beside it; typing meanwhile is kept | suggestion-marks (integration): "fills only the empty fields of a draft, marks them" (+3); assist-form-logic: "takes what the server wrote on a draft clean" (+2) | phone 360 |
| A4 | Suggested fields are marked; editing one removes the mark; Review lists the marked; Put on sale works with marks | suggestion-marks (integration): "an edit clears its field's mark" (+1); assist-form: "fills the empty fields, marks each 'Written for you'" (+6) | phone 360 |
| A5 | On a product on sale a suggestion fills only empty form fields; buyers see nothing until save; saving clears marks | assist-ask: "a product on sale is offered the reply and changed in nothing on the server"; suggestion-marks: "changes nothing of a product on sale" (+4) | phone 360 |
| A6 | Service down or 15 seconds: one plain sentence, fields unchanged, the three questions still show | assist-ask: "a call the device stops waiting for is UNKNOWN" (+1); assist-form: "a service that is down reads one plain sentence" (+3) | phone 360 |
| A7 | Price, MRP, stock, weight, brand, barcode, SKU and the type's questions are untouched | suggestion-marks (integration): "never touches price, MRP, weight, SKU, barcode or stock"; suggestion-marks (unit): "is a closed set of four fields" | any |
| A8 | A suggested category is always one of ours; at most three open questions beside it; none shows none | assist-ask: "a suggested category outside our leaf categories is dropped" and "the questions come with the result, at most three"; assist-form: "shows three questions" | phone 360 |
| A9 | Notes with "call 98xxxxxx10" or the Devanagari digits give a description without the number | writing-reply: "strips before parsing"; writing-contact-stripper: the describe "the contact stripper (spec A9)" (ASCII and Devanagari digits) | any |
| A10 | Count shows at five left; day limit names midnight, month limit the first of next month; never greyed out; three tries = one | assist-ask: "three asks on one product count as one" (+2); assist-counts: "the day limit names midnight"; assist-form-logic: "shows the server's words for a limit" | phone 360 |
| A11 | Monthly limit or ceiling: paused until the first of next month; feature off: not available; rest of the form works | assist-ask: "the shop's money refuses with its reason" (+1); spend-guard: "refuses at listing's month across shops, then at the ceiling" (+1) | phone 360 |
| A12 | A photo the service refuses: asked for another; no other model is tried | assist-ask: "a provider that refuses a photo ends the ask, and no other model is tried"; assist-form: "a refused photo asks for another" | phone 360 |
| A13 | Write it for me with no photo explains; while a photo uploads it waits | assist-ask: "a product with no photograph asks for one"; assist-form: "with no photo a tap explains" (+1) | phone 360 |
| A14 | Each call is in the saved query with shop, outcome, cost in paise; 2 kept, 1 edited, 0 cleared at Put on sale | assist-ask: "fills a draft's empty fields, marks them, leaves the rest, and records the ask" (+3: counts kept, edited, cleared) | any |
| A15 | A shop created after release has AI listing on; the admin can switch it off | feature-access (integration): "opens a new shop with AI listing on, which the admin can switch off for it" | desktop 1280 |
| A16 | The privacy notice names photos and notes | assist-admin-notice: the describe "W8 — the privacy notice (A16)", test "names the use of photos and notes". Wording updated 2026-12-23; Google terms: paid key only (Q46) (section 4) | phone 360 |
| A17 | At the ceiling, image enhancement says it is paused until the first of next month | spend-guard: "refuses images at the platform's image month before the ceiling" and "pauses image enhancement at the ceiling"; assist-admin-notice: the describe "W7 — Improve photos, paused (A17)" | phone 360 |

### 2b. Screens (ux.md W1 to W8)
| Screen | How to reach it | Force it |
|---|---|---|
| W1 "Write it for me" panel | Top of the What it is step, new or edit, shop or admin | No photo: tap with none. Offline: airplane mode. Off: admin turns AI listing off. Limit: needs 50 products a day or a lowered setting |
| W2 Writing | Tap Write it for me with a photo | Slow: past 10 seconds "Taking a little longer"; 15 seconds is the error. Leave the form mid-wait: nothing applies |
| W3 Suggested fields | After a reply: fields marked "Written for you" | A field already typed: shows "Suggested: ... Use this / Keep mine". No category in the reply: picker opens |
| W4 "Buyers will want to know" | Under the panel, up to three questions | Hidden when none are left; "+n more on Review" past three |
| W5 Review "Written for you" list | Review step after a suggestion | Hidden when nothing is marked |
| W6 Admin plan switch | `/admin/orgs/<shop>`, Plan tab, "AI listing" row | Turning off asks first |
| W7 Improve photos, paused | The Improve photos dialog (library or product form) | The platform image limit or the ceiling must be reached |
| W8 Privacy notice | `/policies#privacy` | Text only. Owner gate: do not ship before Google's terms are confirmed |

---

## 3. bulk-photo-drop (6 units)
Where: `/org/<shop>/products/photos`.

### 3a. Acceptance (A1 to A13)
| Id | Do this, see this | Proof | Where |
|---|---|---|---|
| A1 | 30 photos of 9 products (two in three colours) become 9 groups, colour sets as families; a stray bag in its own group or "Not sure" | listing-batch-sort (integration): "30 photos of 9 products, two of them in three colours" (+1: a forgotten photo goes to Not sure). The model is stubbed: the real sort is an owner live check | phone 360 |
| A2 | Picking 60 keeps 50 and says why | bulk-photos-pure: "keeps the first 50 of 60 and reports how many were picked" (+2); listing-batch (integration): "photos are registered before any bytes move ... the 51st is refused" | phone 360 |
| A3 | "30 photos · about 15 MB" before upload; closing at photo 12 and reopening carries on from 13 | bulk-photos-pure: "30 photos of about half a megabyte read about 15 MB" (+11); listing-batch: "a resume keeps the known ones"; verified manually: owner (throttled connection, app closed at photo 12) | phone 360 |
| A4 | Moving a photo, joining two groups and removing one all show before "Make drafts" | bulk-photos-pure: "joins two groups into one product" (+8); bulk-photos-screen: "moving a photo from Not sure into a group shows at once" (+2); listing-batch-sort: "moving a photo, joining two groups and removing one are saved together" | phone 360, desktop 1280 (drag) |
| A5 | Drafts appear one by one; the summary counts match the rows | listing-batch-make: "makes a draft per group, a family from three colours" (+3); bulk-queue-screen: "the summary counts equal the row states" (+1) | phone 360 |
| A6 | A fabric question for 5 kurtas is asked once; "Apply to these" with 4 ticked changes 4; Undo restores 4 | listing-batch-answers: "a fabric question for 5 kurtas is one card listing all 5" and "'Apply to these' with 4 of 5 ticked changes 4, and Undo restores all 4"; bulk-queue-screen: "asks once for five, Apply to these 4" | phone 360 |
| A7 | "Same price for all" on 3 colours asks to confirm ₹899 each; nothing goes on sale | listing-batch-answers: "'Same price for all' on 3 colours confirms and writes ₹899 each" (+1); bulk-queue-screen: "reads the price back and saves it only after Yes" | phone 360 |
| A8 | Put on sale for 9 chosen with 6 complete: 6 on sale, 3 stay with what each needs | listing-batch-answers: "putting 9 chosen products on sale with 6 complete puts 6 on sale"; bulk-queue-screen: "Put ready ones ticks the six" | phone 360 |
| A9 | Grouping down: all photos in one group to sort by hand; one failed suggestion says "write it yourself" and its questions show | listing-batch-sort: "when sorting fails, every photo is in one group" (+3); listing-batch-make: "a failed suggestion ends FAILED and keeps its draft"; listing-batch-answers: "a fabric question for 5 kurtas" (questions still show) | phone 360 |
| A10 | 3 products left of the month, a batch of 9: 9 drafts, 3 suggestions, says why the other 6 have none | listing-batch-make: "3 products left of the day's limit: 3 suggested, 6 end No suggestion with the reason" | phone 360 |
| A11 | A second "Add many products" while one is open opens the open batch | listing-batch: "a second create while one is open returns the open batch" (+1) | phone 360 |
| A12 | Open a product from the queue and come back: the same place | bulk-queue-screen: "a row opens its product with the way back to the same row" (+1); listing-batch-make: "a photo the provider refuses is not routed around" (this one carries the assist A12, not the queue) | phone 360 |
| A13 | Active minutes, products made, put on sale and spend are in the saved query | listing-batch-answers: "the saved query answers a batch's active minutes with its forms' minutes, products made and put on sale" | any |

### 3b. Screens (ux.md B1 to B9)
| Screen | How to reach it | Force it |
|---|---|---|
| B1 Add many products | Products header, the Drafts batch line, or home | Over 50: pick 60. Not a photo: pick a PDF. Offline: airplane mode mid-upload. Feature off: admin switch |
| B2 Sorting | "Sort into products" | Slow: past 5 minutes "Still sorting". Worker down: "Waiting to start", then after 30 minutes "Sort them myself" (needs the worker stopped) |
| B3 Check the groups | When sorting ends, or the home line "Your photos are sorted" | Sort failed or paused: every photo in one group. Over 20 products: join some. "Not sure" pile. Drag from tablet/desktop up |
| B4 The queue | "Make n drafts" | Rows in every state need a limit part-way (a lowered daily setting). A failed row: "Try again" on the row. Empty: all put on sale or removed |
| B5 Question card across products | A question asked of several products in the queue | Stale: answer a product on another phone then Apply. "Other" needs AI listing on |
| B6 Price for a selection | "Same price for all" on a price card | Unusual price: type 1 for a kurta. Unreadable: type words |
| B7 Put a selection on sale | "Put n on sale" in the queue | None ready: "None of these is ready yet". Changed elsewhere: edit one on another phone first |
| B8 "Close this batch?" | Queue menu, Close batch (and "Choose photos" on an emptied B3) | Close while uploading |
| B9 Batch line in Drafts and home | Drafts tab top; home "Needs you now"; "from batch of d MMM" under a draft's name | Appears once photos start uploading |

---

## 4. listing-chat (6 units)
Where: `/org/<shop>/products/new` (chat first), `/org/<shop>/products/<id>/chat`, the form with Back to chat at `?view=form`.

### 4a. Acceptance (A1 to A15)
| Id | Do this, see this | Proof | Where |
|---|---|---|---|
| A1 | "Add product" opens a chat asking for photos; two photos and "cotton kurta, M L XL" lead to a suggestion card with Change on each field | chat-cards: "two photos make the draft (one request) ... leads to the card with Change on each field" (+2); listing-chat-sets: "a suggestion that filled fields writes a SUGGESTION message" | phone 360, 390 |
| A2 | The first question card asks Bhendi-Bazaar.Com's missing needs; marketplace questions come after | chat-cards: "asks required then the type's, leaves marketplace questions out"; chat-reading: "marketplace questions follow after the ready line as optional" | phone 360 |
| A3 | Three questions show three dots; tap "Three-quarter" moves on; Back keeps it; the list shows all three; Change reopens; Save answers applies | chat-cards: "opens on the first question with no pick, skip or Not sure" (+2); listing-chat-sets: "Save answers writes three facts in one version bump" (+1) | phone 360 |
| A4 | "suti hai" for fabric is shown back as "Cotton?" to confirm | listing-chat-read: "\"suti hai\" for fabric is shown back as Cotton and nothing is saved" (+1); chat-reading: "'suti hai' for fabric is shown back as 'Fabric: Cotton?'" | phone 360 |
| A5 | "dedh sau" for price shows "₹150?"; "₹500 for 3" shows the set and per-piece | listing-chat-read: "\"dedh sau\" is read to 150 and \"500 for 3\" to the set as said"; listing-chat-sets: "the numbers set: dedh sau is ₹150 stored as 15000 paise" (+2); chat-reading: "'₹500 for 3' asks 'the set of 3, or each?'" | phone 360 |
| A6 | "Same as..." on a kurta offers the latest kurta and copies only its answers, after confirming | listing-chat-sets: "copy preview and Copy answers on a kurta copy only its answers"; chat-reading: "offers the shop's latest in this category first" | phone 360 |
| A7 | Gujarati writing gets Gujarati chat replies and English cards | chat-copy-languages: "%s has English, Hindi, Gujarati, Urdu and Hinglish, none empty" (+1); listing-chat-read: "the chat takes the language of the read message"; chat-reading: "a Gujarati chat words its saved line in Gujarati". Owner gate: a native reader (section 4 of this report, open items) | phone 360 |
| A8 | With the minimum met the chat says ready and offers Put on sale | listing-chat (integration): "a minimum that is met says ready, once"; chat-reading: "with the minimum met the chat says the product is ready" (+1) | phone 360 |
| A9 | Switch to form shows every answer; Back to chat returns to the same card | chat-frame: "Switch to form on a new product opens the new-product form"; chat-cards: "two answers so far are sent as a set, then the form opens"; listing-chat-sets: "Save answers writes three facts in one version bump" | phone 360, tablet 768 |
| A10 | A product made in the form opens its chat with what buyers still want to know | listing-chat (integration): "opening a product made without the chat makes its chat and lists what ..." | phone 360 |
| A11 | "How do I ship?" gets the pointer to Help | listing-chat-read: "\"How do I ship?\" is off topic"; chat-read: "an off-topic message carries nothing but its intent"; chat-reading: "an off-topic message is answered by the server's line with Help" | phone 360 |
| A12 | Suggestions paused: cards still work; typed answers are asked to be tapped | listing-chat-read: "with suggestions paused the read is refused" (+2); chat-cards: "with suggestions paused nothing is called and the shop is asked to tap" | phone 360 |
| A13 | A team answer shows as from the Bhendi-Bazaar.Com team | listing-chat-sets: "an admin twin's set is from the team"; listing-chat: "a team line says so and another member's is named" | desktop 1280 (admin) |
| A14 | Removing a draft removes its chat; switch counts stay in the saved query | listing-chat (integration): "switches are counted with the question open, capped at 50 entries, and survive a removed draft" (+1) | any |
| A15 | Offline a tapped answer shows "Not sent yet" and saves on return; after another phone changes the fabric, the chat says so and asks which to keep | chat-cards: "a set made with no connection says 'Not sent yet'" (+2) and "someone else changed it: it says who and asks which to keep"; chat-store: "come back in the order they were made"; listing-chat-sets: "an earlier set cannot be undone" (+1, the undo half) | phone 360 |

### 4b. Screens (ux.md C1 to C11)
| Screen | How to reach it | Force it |
|---|---|---|
| C1 The chat | Add a product; or a row's Chat; Back to chat | Open failed: airplane mode then open. Removed on another phone. Stale: leave 10 minutes. Slow: typed read past 3 seconds. Archived product: read-only with Restore |
| C2 Photo sheet | Add photos | Offline photos wait. A refused file. Limits show as in assist W1 |
| C3 Writing and the suggestion card | Write it for me from the sheet | Failure: airplane mode. No category: next card is "What is it?" |
| C4 Question card | After the suggestion | Held picks: close the app mid-card. Save failed: airplane mode on Save answers. "Other" unmatched: type nonsense. Paused: lower the limit |
| C5 Numbers card | When price, MRP, stock or weight is next | "₹500 for 3": set or each. Unusual price: type 1 |
| C6 "Same as..." picker | "Same as..." under a type question | No other product in the category: empty line |
| C7 Ready message | When the minimum is met | Marks remain: "n things we wrote for you haven't been checked" |
| C8 "For the marketplaces" | After C7, or on a product on sale, when a marketplace asks more | Needs a connected marketplace. Final words and sending came from sale-preview U6. Refusal card shows only after a send, not on opening the chat (known gap) |
| C9 Save problems as messages | Offline, a refused value, another member's change | Duplicate SKU. Put it on sale on a second phone while sets wait |
| C10 Form with Back to chat | Switch to form | "Saved in the form: facts" when the form answered the open question |
| C11 A row's Chat action | Products row menu and a product's page (shop and admin) | Admin shows "Chat for shop" |

---

## 5. sale-preview (6 units)
Where: the chat's ready card, the form's Review step (`?step=review&preview=1`), a product on sale at `/org/<shop>/products/<id>`.

### 5a. Acceptance (A1 to A12)
| Id | Do this, see this | Proof | Where |
|---|---|---|---|
| A1 | A draft gaining its packed weight (the last item) shows the ready card in the chat | sale-preview-ui: "the card stands only while the minimum holds on a draft" (+1); chat-reading: "the ready card shows the photo, name, price and stock, with Preview" (+1) | phone 360 |
| A2 | Preview shows the product page as a buyer sees it: full screen on a phone, beside the form on a computer | sale-preview-ui: "Preview opens 'As buyers will see it' with the draft saved first"; chat-reading: "when Preview is tapped the form opens on Review with the preview up" (+2). From `lg` the panel stands beside the form and the chat (Q20): sale-preview-ui "the preview is a live side panel from lg" (Q1-L1 to L7), chat-reading Q1-C1, Q1-C2; the real layout at 1280px is an owner live check | phone 360; desktop 1280 (owner live check) |
| A3 | Amazon missing a barcode is unticked, says "Needs a barcode", tapping offers the chat; once answered it is ticked | sell-places (integration): "reads Amazon as needing the fact it asks, and ready once that is answered" (+1); sale-preview-ui: "Amazon missing a barcode is unticked and says Needs a barcode"; chat-reading: "a marketplace that needs facts is not ticked and not sent" | phone 360 |
| A4 | Google on in the shop's settings shows as included, not tickable per product | sell-places (integration): "shows a feed the shop turned on as included"; sale-preview-ui: "lists Bhendi-Bazaar.Com as always, Amazon ready and ticked, and a feed as the shop's setting" | phone 360 |
| A5 | Unticking Amazon and Put on sale lists on Bhendi-Bazaar.Com only | start-listings: "Put on sale with no channels enqueues nothing for a marketplace"; put-on-sale-routes: "with no channels asks nothing of channels and starts nothing" (+3); sale-preview-ui: "unticking Amazon makes the button name Bhendi-Bazaar.Com only" (+2) | phone 360 |
| A6 | Put on sale with Amazon ticked shows "On sale now", the share link and Amazon "sending"; if Amazon refuses, it stays on sale and Amazon shows the reason | start-listings: "with Amazon kept, the sale and one start-listings job commit together" (+5); sale-preview-after: "A6: with no marketplace it is the shop's link, Share and Copy" (+4). A real send is an owner live check | phone 360 |
| A7 | Edit from the preview, then Back: the preview with the change shown | sale-preview-ui: "Edit closes the preview and Back to preview brings it back" | phone 360 |
| A8 | A product on sale offers "Where it will sell"; adding Amazon later starts its listing | start-listings: "adding Amazon to a product on sale starts its listing in one job" (+5); sell-places-add-routes: "the shop's route adds for the verified shop" (+1); sale-preview-after: "A8: a ready marketplace not yet started reads Not on Amazon yet and Add it starts it" (+3) | phone 360 |
| A9 | In the queue, 6 ready products ask one confirmation with counts per channel | sell-places (integration): "counts each marketplace per product" (+1); bulk-sale-places: "with no channels asks nothing of channels"; bulk-queue-screen: "A9: B7 counts each marketplace, sends the ticked ones with the sale" (+2) | phone 360 |
| A10 | Two unchecked suggested fields are named in the preview; Put on sale still works | sell-places (integration): "counts the fields still marked as suggested". No screen test names A10 | phone 360 |
| A11 | A shop without the Channels plan sees its marketplaces explained on tap | sell-places (integration): "reads every marketplace as locked for a shop without the Channels plan"; sale-preview-ui: "without the Channels plan Amazon carries a lock and the tap opens the plan sheet" | phone 360 |
| A12 | Amazon turns it down for its barcode: "Needs attention" with the reason; fixing the barcode in the chat sends it again; it stays on sale | start-listings: "the marketplace's refusal counts as a Home line for the shop"; home-attention: "A12: a refused create is a line with its marketplace" ; sale-preview-after: "A12: a turned-down listing shows Amazon says, Fix it in chat" (+2). Open: the chat reads the refusal only after a send, not on opening | phone 360 |

### 5b. Screens (ux.md P1 to P8)
| Screen | How to reach it | Force it |
|---|---|---|
| P1 Ready card | In the chat after the last answer; top of Review | Opening a ready draft again shows it again. Zero stock line. Unchecked marks line |
| P2 Preview | Preview on the card or Review; a product's page | Offline: "Couldn't load the preview". Removed product. Unsaved typing: saved first, "Showing what's saved". Side panel from `lg`: built (Q20), layout at 1280px unseen |
| P3 "Where it will sell" | Below the preview | Needs a connected Amazon. No Channels plan: locks. Lapsed connection: "needs reconnecting". Nothing connected: "Sell on Amazon too?" |
| P4 A marketplace that can't be ticked | Tap a row that is not ready | Not made from here (Flipkart), no category, family member, locked |
| P5 Put on sale to the places chosen | The primary button on P1 or P2 | Already on sale on another phone. A marketplace lapsing meanwhile: the sale goes ahead |
| P6 On sale now | After Put on sale | Amazon "Pending" then its answer. Refused: "Needs attention", "Fix it in chat". Page choice: "Choose". Refused: "Amazon says: {reason}" and "Fix {what}, and we'll send it again." (Open its listing when no issue names a fact) |
| P7 "Where it's selling" | A product on sale's page | "Add it" on a ready marketplace. Daily look refreshes states. The team's add asks for a reason, shown to the shop (Q18, done 2026-12-26). The team has the same block on its own product page for a product on sale (`/admin/products/[id]`, with the required Why box); a draft or archived product shows none (Q19, 2026-12-26) |
| P8 Home line | Home, "Needs you now" | "n Amazon listing needs a fix"; "n products: choose their Amazon page" (opens the marketplace's Listings) |

---

## 6. voice-input (4 units)
Where: the microphone inside the notes box, the chat's message box and a question card's "Other" box.

### 6a. Acceptance (A1 to A12)
| Id | Do this, see this | Proof | Where |
|---|---|---|---|
| A1 | The microphone shows in the notes box, the chat and a question card's Other box | voice-box: "is a button inside the box with the signed-off label"; voice-u4-chat: "sits in the message box, with the signed-off label" (+2: card box) | phone 360, 390 |
| A2 | Tap: the box becomes the recorder; a 40-second Gujarati note lands written in Gujarati; a corrected word is what is used | voice-box: "turns into the recorder with the clock" (+1); voice-note (integration): "delivered returns the words once to two racing devices"; voice-transcribe (integration): "a stubbed transcript lands DONE". The real Gujarati read is an owner live check | phone 360 (Android Chrome and iPhone Safari) |
| A3 | At two minutes the note sends itself and says so; the bin discards and restores the box | voice-box: "the bin discards the note and brings the box back as it was" (+2: two minutes); voice-note-schema: "refuses a note past two minutes"; voice-note (integration): "create is refused, before any upload link" | phone 360 |
| A4 | A spoken note leads to the same suggestion as the same words typed | voice-u4-chat: "sent, the words are the shop's message read like typed ones" (+1) | phone 360 |
| A5 | "Price dedh sau" is shown back as "₹150?" | heard-numbers: "'price dedh sau' heard as 150 is one price row of 150 rupees"; voice-transcribe-purpose: "keeps the words, the language, what was heard and the numbers" (+1); voice-transcribe (integration): "a stubbed transcript lands DONE" | phone 360 |
| A6 | After writing out, the recording cannot be found anywhere, including the media library | voice-transcribe (integration): "a stubbed transcript lands DONE on the reserved row, the recording is ..." ; voice-note (integration): "create reserves a Writing row at the worst case" | any |
| A7 | A spoken phone number does not appear in the suggestion | voice-transcribe (integration): "a phone number is marked and the words stay as said" | any |
| A8 | Microphone blocked: how to allow it, and typing still works | voice-box: "a blocked microphone says so, with Try again and Type instead"; voice-u4-chat: "shows how to allow it and Type instead closes it"; voice-u4-parts: "on Chrome: the title, the blocked line, Chrome's steps" | phone 360 (Chrome and Safari) |
| A9 | A note recorded offline is sent when the connection returns; work goes on meanwhile | voice-box: "offline at send: saved on the phone with the signed-off line" (+2) | phone 360 |
| A10 | A silent note says nothing was heard and offers to try again or type | voice-transcribe (integration): "nothing heard ends final, the object is deleted"; voice-note (integration): "uploaded refuses an empty object"; voice-transcribe-purpose: "cuts text over 2,000 characters" | phone 360 |
| A11 | Suggestions paused: the microphone explains and typing works | voice-box: "the paused month is said in the box's own words, then 'You can still type'"; voice-note (integration): "create is refused, before any upload link, when the shop's money is spent ..." (+1) | phone 360 |
| A12 | The privacy notice names spoken notes | assist-admin-notice: the describe "V6 — the privacy notice names spoken notes (voice-input A12)", test "adds the signed-off sentence on spoken notes". Wording updated 2026-12-23; Google terms: paid key only (Q46) | phone 360 |

### 6b. Screens (ux.md V1 to V6)
| Screen | How to reach it | Force it |
|---|---|---|
| V1 Microphone | A button in the notes box (Photos and words sheet, Write it for me panel), the chat's message box, a question card's Other | Busy mic: open a call app. No recording support: an old browser. Paused or off: lower the limit or switch AI off. Keyboard's own mic note appears |
| V2 Recording | Tap the microphone | Silence 5 seconds: "We can't hear you". Interrupted: lock the screen or take a call. Leaving the page: "Discard your voice note?" |
| V3 Writing out | Send the note | Offline at send: "kept on the phone". Slow: past 10 seconds. Failed: "Try again" (needs a stopped worker). Silent or noisy note |
| V4 What you said | When written out | Contact heard: say a phone number. Numbers heard: "We heard some numbers" rows (form and chat). Edit then the voice mark stays until the box is cleared |
| V5 Allow the microphone | Tap the microphone when blocked in the browser | Chrome, Safari and general steps; "Still blocked" on a second try |
| V6 Privacy notice | `/policies#privacy` | Text only |
| Chat first message | "Type it or speak it." ends the first message in all five languages (written by the build; needs the owner's native read, as the other chat sentences do) | chat-copy-languages |

---

## 7. video-input (5 units)
Where: "Add a video instead" under the photo slots, in the chat's photo sheet and the form's Photos and video step.

### 7a. Acceptance (A1 to A10)
| Id | Do this, see this | Proof | Where |
|---|---|---|---|
| A1 | "Add a video" is on the photo sheet; a video over 90 seconds or over 200 MB is refused with the limit before upload | video-link: "reads 'Add a video instead' with its hint" (+5, incl. "refuses 2:00 before anything is sent"); video-read-schema: "refuses a video past 90 seconds or 200 MB" (+1). The limit is 90 seconds and 200 MB everywhere | phone 360, 390 |
| A2 | A 40-second video shows its data use; an upload stopped by closing the app picks up where it stopped | video-link: "previews the length and the data line" (+8); video-read (integration): "parts signs the links asked for and reports what the store holds" (+1); private-object-store: "an upload the store does not know is gone". The real resume after sleep is an owner live check | phone 390 (iPhone Safari 16.4+, Android Chrome) |
| A3 | While it is read, the seller can type notes and move between steps | video-link: "creates the read with its ask id, sends the parts in order, finishes" (+3) | phone 360 |
| A4 | A video of a blue kurta turned round with "cotton hai, M L XL" gives a suggestion mentioning cotton and sizes, nothing unseen or unheard | video-read-job: "a stubbed read lands DONE on the reserved row" (+2); video-use: "an unchanged read applies its own suggestion to the empty fields"; video-read-reply: "marks a phone number in the words". The real read is an owner live check | any |
| A5 | What was said is shown in the language spoken, correctable before use; a heard price is shown back | video-found: "shows the signed-off words, four unticked frames and the words to correct" (+1); video-found-form: "shows what was found on the Photos and video step" (+1); video-read-job: "a stubbed read lands DONE" | phone 360 |
| A6 | Four frames are offered; ticking two adds exactly two product photos | video-use: "two ticked frames add exactly two photos after the ones already there" (+4); video-found-chat: "Write it for me uses the read with the ticked frame" | phone 390 |
| A7 | "Also show this video to buyers" off: the video cannot be found anywhere after reading; on: it plays in the gallery | video-use: "a video shown to buyers joins a draft's gallery after its photos" (+1); video-read-job: "a stubbed read lands DONE" (+1); video-read: "create counts the product, reserves the worst case before any upload". Playback of a real video: phone check | phone 390 |
| A8 | A dark, silent video says it could not be read and offers photos or typing | video-read-job: "a dark, silent video is DONE with nothing to offer and its reason" (+2); video-use: "a read with no suggestion in it applies nothing and says so"; video-found-chat: "an empty read says why and offers Add photos and Type a note" | phone 360 |
| A9 | A video uses one of the shop's 50 a day; paused: the option explains it and photos still work | video-read (integration): "create counts the product, reserves the worst case before any upload" (+2); video-use: "with the video still in the store: reserves again, raises the attempt" (+1); video-link: "says a day's limit reached in the assistant's words" (+1) | phone 360 |
| A10 | The privacy notice names videos | video-found: "the privacy page names videos, as its own paragraph after the voice one". Wording updated 2026-12-23; Google terms: paid key only (Q46) | phone 360 |

### 7b. Screens (ux.md D1 to D6)
| Screen | How to reach it | Force it |
|---|---|---|
| D1 "Add a video instead" | The photo sheet in the chat; the form's Photos and video step | Reads "Add a video too" once photos are in. Browser cannot pick video: old browser. Paused or off: lower the limit. Camera blocked: Record says so with the steps (Chrome, Safari, other) |
| D2 A short video | Tap D1 | Past 90 seconds (shown rounded up, 90.4 s reads 1:31) or over 200 MB or not a video. Offline Use this video. Camera blocked: the sheet says so and Pick from your phone stays. The "for buyers to watch" hint sits under today's Add video link field |
| D3 Uploading | Use this video | Airplane mode mid-upload ("Upload paused"). Close the app mid-way: it carries on at next open. Three failed parts: "Try again" |
| D4 Watching your video | After upload | Draft's row in Drafts says "Watching your video...". Failed read: "Try again". Past 15 minutes: "taking longer than usual" |
| D5 What we found | Where D1 was, or a chat message | Nothing found (dark video). Frames only or words only. Expired after 7 days: "What we found has expired". A frame picture older than 5 minutes may show broken until the next refresh (known) |
| D6 Privacy notice | `/policies#privacy` | Text only |

---

## 8. Open items

### 8a. The owner's release gates (from next-steps.md, "Before an AI part is released")
- **Google paid-tier terms.** Read by the build session on 2026-12-23: confirmed for a PAID key only (a Cloud project with active billing); the owner still has to make sure the production key's project has billing, and the free key must never serve real shops (Q46, docs/INTEGRATIONS.md).
- **The privacy notice wording.** Updated 2026-12-23 to match the terms (provider named, no-training claim on all three notices, misuse-log and other-countries disclosures; "does not show them to anyone else" removed). The policies page is dated 2026-12-23.
- **The 20-product evaluation set.** Put the products in `tests/fixtures/assist-eval/` (its README says how), then run `npm run assist:eval -- --yes`. Without `--yes` it only counts calls and estimates cost. This decides ai-listing-assist A1 and A2.
- **The Gemini key must serve text, audio and video.** Not checked: no key in the build.
- **The five-language check.** The Hindi, Gujarati, Urdu and Hinglish sentences were written by the build agent by hand from the English, with no translation tool and no native reader. Someone who reads them must check them (listing-chat Q15, A7; also the chat's first-message sentence, not yet added).
- **The platform configuration questions** stay open; the AI parts use the settings module of programme Q46 meanwhile.

### 8b. Live checks never done (they need real keys or a phone)
- The real audio read: a Gujarati WebM and a Hinglish MP4 sent as audio/m4a (voice-input).
- The real video read, and its token counts per second (video-input Q6); the 90-second copy and the 20 MB inline limit.
- The multipart upload to the private store, with real signed parts of 8 MB.
- The on-phone compression with `mediabunny` 1.66.5 (iPhone Safari 16.4+, Android Chrome); a 100 MB file in IndexedDB.
- Resume after the phone sleeps or the app is closed mid-upload.
- Marketplace sends: a real Amazon create, a real refusal, and the daily look.
- The Flex tier: the `service_tier` field name and that Flex is accepted with inline media.
- Frame pictures from private signed links; a shown video playing in the gallery.
- Real microphone recording, the browser's prompt wording, a call interrupting a recording.
- Every screen, at 360/390, 768 and 1280.

### 8c. Open findings and deviations that matter, by part
**listing-drafts**
- Fixed 2026-12-26 (gaps-a): the row thumbnail (now pinned by a test), the draft page 404, "Carry on?" per shop with Add photos and the refused case, refresh on focus, the inline labels, the clock in render, and a create that timed out being made twice (the device sends its own draft id; listing-drafts Q43). Still not checked: how the thumbnail looks on a phone.
- Fixed 2026-12-26 (gaps-f): "Carry on?" is hidden for a member without add rights from the first render (`canAddProducts`, one rule in `org-auth`, enforced by the draft-create route). The Drafts tab's Continue and Home's "{n} drafts to finish" need no check: opening a draft is a read and a save is the draft routes' own guard (listing-drafts Q6: any member).
- A save naming stock and answers costs 11 statements, not 10 (the budget test says 11, Q38).

**ai-listing-assist**
- "Use this" on Category goes through today's category-change sheet; the mark is set when the form takes the value.
- Fixed 2026-12-26 (gaps-a): a failed upload inside the gallery now reads "haven't uploaded", and the focus helper waits for a hidden group to open. Fixed 2026-12-26 (gaps-d): `ui/progress.tsx` is the one progress bar, and the four hand-made ones (assist, voice, video line, selection bar) use it; a test fails on any new `role="progressbar"` outside `ui/`.
- A new usage route for W7 was added beyond the TRD's list (Q45).
- Over five key features cannot reach the eval report as a list; the script flags it instead.

**bulk-photo-drop**
- B1's "paused: reason" line shows the generic words when AI listing is switched off (which is the true reason); a spend-limit pause is now named on B1 too, read from the shop's usage. Fixed 2026-12-26 (gaps-a) with: "Try again" on a failed Sort them myself, a specific message for a shop with no code, and the status constants.
- A re-picked photo is a new photo of the batch.
- B6 "Each its own" shows one list and one confirmation sheet listing each amount, not one sheet per product.
- No real-device check of the shrinking canvas path.

**listing-chat**
- A typed message sent while reading is paused is kept in the chat but not recorded on the server (listing-chat Q11, by design; a line typed on a new product before its draft exists is also kept on the device only, and is not shown after the draft is made).
- Row and page chat links build the path inline beside the Edit links.
- The summary panel's "what's left" does not yet count the numbers card.

**sale-preview**
- The home choose-a-page line opens the marketplace's Listings.
- `Show more` is the existing tap-to-expand line; the "Checking…" row of P7 is the product page's own server read, so it has no row of its own.

**voice-input**
- Wrong audio type is reported as TOO_LARGE (a new value would need a migration for no change on the device).
- The unusual-price sentence says "this kind of product" only before a category is picked.
- Two overlapping calls on one row after a worker dies mid-call can both run (not fixed).

**video-input**
- Wording fixed 2026-12-23: the spec and TRD examples now say over 90 seconds or over 200 MB; the limit is unchanged.
- U4 review, fixed 2026-12-26 (gaps-d): a Cancel taken offline is remembered on the phone and sent when the connection returns or the app next opens (the server's cancel is idempotent), and the video line shows a small picture of the picked video drawn on the phone, the icon where the browser cannot. Not checked: the picture on a real phone and a real encode.
- U5, fixed 2026-12-26 (gaps-d): after `ALREADY_USED` the device re-reads the draft's gallery and version at once and adopts them (a used read's poll now also carries the gallery).
- U1 review, left open: a Cancel racing the upload start can orphan one multipart upload (the bucket's one-day abort bounds it).
- U5 review, left open: the chat has no team card (the team's chat has no photo sheet); a frame card older than 5 minutes shows broken pictures until the 30-second poll re-signs them.
- The handoffs do not number the review items, so "items 2, 5 and 9" of the U5 review could not be matched; the open ones are the lines above.

### 8d. Questions for the owner
1. Done 2026-12-26 (owner decision, sale-preview Q18): the team gives a reason when adding a marketplace to a product on sale; the admin route requires it and the shop reads it in its team history.
2. Is `+91 84528 05732` the right shop phone in `src/lib/config.ts`? It came from main's later change (commit 1a409a3d "config: number updated") over this branch's 05730.

### 8e. Release order and migrations
- **Ship listing-drafts U8 and U10 together.** U8 retired the old Add product route (a 405) and U10 repaired it by moving the form to drafts. Neither is safe alone.
- listing-drafts has two releases: N (U1 to U6, the safety work, no way to make a draft) and N+1 (U7 to U11).
- All migrations are additive. Folders in `prisma/migrations` added by this programme, in order:
  - 20261214090000_product_drafts_understood
  - 20261215100000_writing_ledger
  - 20261216090000_ai_listing_feature
  - 20261218120000_product_measure
  - 20261220090000_product_suggestion_marks
  - 20261220100000_assist_ask
  - 20261221090000_listing_batch
  - 20261222090000_batch_group_family
  - 20261224090000_listing_chat
  - 20261226090000_voice_notes
  - 20261231090000_platform_listing_choose_mode
  - 20270102090000_video_reads
- One new package: `mediabunny` 1.66.5 (MPL-2.0), loaded only when a video is shrunk.
- The reference data the parts need ships as migrations, not seeds (CLAUDE.md invariant 7).

### 8f. Close-out is not done, on purpose
- No spec Status is flipped and no build doc is deleted. The owner needs each part's `ux.md` and `trd.md` to walk the screens.
- After the walk, per part: `npm run spec:status -- ai-listing/<part> Implemented` (ADR-0073, ADR-0081), then update that part's row in `docs/BACKLOG.md`, then `/bb-sdlc pr-finish`.
- ADR-0088 acceptance is still to confirm at that step.
