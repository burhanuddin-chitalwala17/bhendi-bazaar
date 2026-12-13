# UX — ai-listing/listing-drafts

- **Status:** Signed off
- **Verified:** 2026-12-13
- **Prototype:** the programme's, signed off (programme Q43): https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN ·
  source [../prototype/](../prototype/). Screens this part uses: **1 · Products and drafts**
  (`Main.dc.html`), **10 · Switched to the form** (`Form.dc.html`, its save line and Put on sale),
  **11 · Put on sale with something missing** (`Missing.dc.html`), **14 · Offline and refused saves**
  (`Offline.dc.html`), **9 · On sale now** (`OnSale.dc.html`, its Bhendi-Bazaar.Com half). No new
  screen was drawn: every state below is a variant of one of these or of a shipped screen.
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [../decisions.md](../decisions.md),
  [../hld.md](../hld.md) D1–D3, D14, product-form (`docs/specs/own-store/product-form/`),
  today's `src/components/shared/forms/product/` and `src/components/product/console/`

> Phone first (~360px). The form a seller knows stays the form; what changes is that nothing in it
> is ever lost, nothing is on sale until Put on sale, and drafts have a home. Release N (Q13) has
> no UI: everything below is release N+1. Words: **draft**, **Put on sale**, **Bhendi-Bazaar.Com**
> (programme Q34); never "Go live", "publish" or "BBC". Interface in English (programme Q27).
> Buttons are never disabled ([ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)).

## Screens
| # | Screen | Route | Reached by | Serves | Prototype |
|---|---|---|---|---|---|
| S1 | Products, **Drafts** tab | `/org/[orgId]/products?shelf=drafts` | Products → Drafts; home "drafts to finish" | R8, R9, R14 (bulk mark) | 1 |
| S2 | The product form on a draft: save line and Put on sale | `/org/[orgId]/products/new` (from listing-chat, `…/new?view=form`, as Add a product opens the chat), then `/org/[orgId]/products/[id]/edit` once the draft exists | Add a product; a draft's Continue | R1, R3, R5, R14–R16 | 10, 14 |
| S3 | "Almost there" sheet | Over S2 | Put on sale with something missing | R4, R5 | 11 |
| S4 | On sale now | After S2 | Put on sale with everything | R6, R7, R4 (zero stock) | 9 |
| S5 | "Remove this draft?" sheet | Over S1 or S6 | A draft's Remove | R9 | — (a `HandoffSheet` like today's delete) |
| S6 | A draft's own page | `/org/[orgId]/products/[id]` | Tapping a draft's name in S1 | R9, R11 | — (today's product page with a Draft badge) |
| S7 | Shop home: drafts line and setup list | `/org/[orgId]` | Signing in | R8, R18 | — (today's "Needs you now" and setup list) |
| S8 | "Carry on?" notice | Top of S1 and of Add a product, once per device | First visit after release with an old device draft | R17 | — (today's `DraftNotice`) |
| S9 | Team: the same form for a shop | `/admin/orgs/[orgId]/products/new`, `/admin/products/[id]/edit`; the admin's products list | Admin → shop → Add product for this shop | R11 | — (today's admin form) |

The **"Copy from"** start (R1, A10) keeps today's screen; only its timing changes: nothing is made
until the first change, then S2's save line appears.

## Journeys
1. **Start on a phone, finish on a computer (A1).** Products → **Add a product** → the form,
   "Photos and video" step, save line "Saved as you go once you start" → adds two photos → save
   line "Draft saved just now" → What it is → types a name → closes the app. On a computer:
   Products → **Drafts · 1** → the row shows both photos' first as its picture, the name, "5 things
   left" → **Continue** → the form opens at "What it is", the step they last left, with both photos
   and the name.
2. **Put on sale with something missing (A3).** Review → **Put on sale** → S3 "Almost there"
   lists "Packed weight · Price & stock · so shipping can be priced"; behind it the form has opened
   "Price & stock" → **Go to Packed weight** → the sheet closes and the weight field is focused →
   types 300 g → save line "Draft saved just now" → Review → **Put on sale** → S4.
3. **Put on sale with everything (A4, A5).** Review → **Put on sale** → the button shows its busy
   state → S4 "On sale now", with "Stock is 0 — it shows as out of stock until you add some." when stock is zero → **View product** → the product is on sale; under Products it is in On sale and Drafts has one fewer.
4. **Remove a draft (A7).** Drafts → row's **⋯** → **Remove draft…** → S5 → **Remove draft** →
   toast "Draft removed" → the row is gone. (From S6 the same sheet.)
5. **No connection (A14).** Typing a description on the train → save line "Not saved yet — we'll
   keep trying." → adds a photo; its tile shows "Waiting to upload" → the signal returns → the
   line turns "Draft saved just now"; the photo uploads.
6. **Refused save (A14, R15).** Types SKU KUR-014 → leaves the field → under the field: "KUR-014
   is already used by "Rayon dupatta" in your shop. Pick another, or leave it empty." Save line:
   "Not saved — 1 thing to fix". The refused save writes nothing (hld.md D3); the device sends the
   other changed fields again at once without the SKU, so only the refused field waits. Typing stays.
7. **Two phones (A15).** Aamir changes the price on his phone → on this phone the next save is
   refused → a notice at the top: "Aamir changed this product 2 minutes ago. You're seeing the
   newest copy, with your own changes put back and marked. Check them, then carry on." → each
   re-applied field shows "Your change" → the seller carries on; the next save goes through.
8. **The old device draft (A17).** First visit after release → Products shows S8 "We kept a
   product you were making on this device — carry on?" → **Carry on** → the form opens as a
   draft holding it, save line "Draft saved just now". **Discard** removes it; the notice never
   shows again on this device.
9. **The team makes one for the shop (A9).** Admin → shop → **Add product for this shop** → the
   same form with today's team banner and reason → the draft shows in the shop's Drafts as "Made
   by the Bhendi-Bazaar.Com team" → the admin's **Put on sale for shop** puts it on sale and the
   shop's history reads "Bhendi-Bazaar.Com team put this on sale · {reason}".
10. **A product already on sale (A8).** Unchanged: the edit overview, **Save changes**, today's
    "We kept what you typed at {time}." device draft and "Leave without saving?" sheet.

## State matrix — S1 Products, Drafts tab
| State | What the person sees | Action |
|---|---|---|
| First use | The tab "Drafts · 0" shows from release day. Empty state: "No drafts. A product you start is kept here until you put it on sale." A shop with no products at all sees today's "No products yet" with its body changed to "Add your first product. It stays a draft until you put it on sale." (the shipped "…and it goes on sale in your shop" is no longer true) | **Add a product** |
| Empty | Same as first use (the shop has products on sale but no drafts) | **Add a product** |
| Loading | Today's `ProductsTableSkeleton`; a background refresh (returning to the tab) keeps the rows and refreshes counts silently | — |
| Partial | Each row is whole or missing on its own: a draft whose photo failed to load shows the photo placeholder and its name; counts still show | Continue |
| Success | Rows newest first (last changed): photo or placeholder, name or "Untitled", "{n} things left · {first two missing}" or "Ready to put on sale", bulk drafts "from batch of {date}" (bulk-photo-drop), team drafts "Made by the Bhendi-Bazaar.Com team"; **Continue** on each. Footer line explains drafts (copy deck) | Continue |
| Retryable error | Today's list `ErrorState`: "Couldn't load your products. Try again." | Try again |
| Terminal error | n/a — the list has no input to correct; a shop without access sees today's portal guard | — |
| Refused | n/a — any member who may add products may see drafts (Q6) | — |
| Stale | A draft changed on another device shows its newer state on the next load; the list refreshes on focus. No age banner: the row's own time "Changed 3 hours ago" says how old it is | Continue |
| Long content | Name wraps to two lines, then ends in "…"; missing items list the first two then "+{n} more" | — |
| Many items | Today's search (name or SKU), category filter and pagination apply to Drafts; count in the tab is the shop's total drafts | Search |
| Slow | Skeleton rows stay; nothing else needed (a read) | — |
| Phone / tablet / desktop | Phone: rows (`ResourceList`), Continue as a full-width row action. `md:` a table: photo, name, things left, changed, Continue. `lg:` the same, wider; no side panel | — |

Tabs become **On sale · {n}** (today's "All", which never counts drafts), Low stock, Sold out,
**Drafts · {n}**, Archived (Q14). The page header's actions stay "Add a product" and "Add many at
once" (bulk-photo-drop changes the second). Departures from prototype screen 1, which is shape (programme
Q43): it showed only On sale / Drafts / Archived and the labels "Add product" / "Add many
products"; the shipped Low stock and Sold out tabs and "Add a product" stay. On-sale rows' shipped
"Live" badge becomes "On sale", so a row reads either "Draft" or "On sale" (Q14).

**No UI in this part, by design:** release N (Q13); the measure record (R12, A11), read only in the
saved query; products from before the release, the bulk sheet and marketplace import (R13, A12,
A13), which keep today's screens and words. **Where drafts are refused (R2, A2)**, nothing new is
drawn: a draft is never listed in the offer, auction, marketplace-link or product-merge pickers,
which list products on sale only; a buyer reaching a draft's address gets today's not-found page;
a cart or buy-now line naming a draft is refused at checkout with today's "That item is no longer
available".

## State matrix — S2 The form on a draft (save line, saving, Put on sale)
| State | What the person sees | Action |
|---|---|---|
| First use | A new product, nothing typed: the five steps as today; under the title the save line "Saved as you go once you start". No draft exists yet (R1) | Add photos |
| Empty | n/a — a draft with every field empty cannot exist; the first change makes it | — |
| Loading | Opening a draft: today's form skeleton, then the form at the step last left (Q15). Saving: the save line "Saving…" (never a spinner over the form) | — |
| Partial | One field refused: that save writes nothing (hld.md D3, failure modes); the device resends the other changed fields without it, so they save and only the refused field waits, its reason at the field, save line "Not saved — 1 thing to fix". Photos: each tile on its own — "Uploading", "Waiting to upload", "Couldn't upload · Try again", or refused for its file ("This file can't be used: {reason}" in today's media manager words, with Remove) | Fix the field / Try again / Remove |
| Success | Save line "Draft saved just now", ageing to "Draft saved 2 minutes ago"; a step chip keeps today's "{n} to fix" counts | Next |
| Retryable error | Offline or a timeout: save line "Not saved yet — we'll keep trying.", and under it "Your typing and {n} photos wait on this phone." Typing and photos wait on the device and are sent when the connection returns. Put on sale while offline: sheet "You're offline. This goes on sale when the connection is back — keep this screen open." with **Cancel** (Q16) | Keep working |
| Terminal error | A refused value (R15): the reason at the field, the step chip counts it; the save line "Not saved — {n} to fix · Show" opens the first. Reasons in the copy deck | Show |
| Refused | Conflict (R16): the notice "{who} changed this product {when}. You're seeing the newest copy, with your own changes put back and marked. Check them, then carry on." Each re-applied field: "Your change". A draft removed elsewhere: "This draft was removed on another device." with **Back to drafts**. Put on sale elsewhere meanwhile (the quiet save is refused, hld.md D3): "This was put on sale on another device. Your changes here aren't saved yet." with **Open product**, which opens today's edit of the product on sale with these changes kept as its device draft (R10) | Carry on / Back to drafts / Open product |
| Stale | Returning to the tab after 10 minutes or more: the draft is re-read; if it changed elsewhere, the conflict notice above; if not, nothing shows | — |
| Long content | As today's form (field limits from `product.schema.ts`); the save line never wraps: "Not saved yet — we'll keep trying." fits at 360px | — |
| Many items | n/a — one product; the gallery's 10-item cap is today's | — |
| Slow | A save over 3 seconds: the line stays "Saving…" and the seller keeps typing; Put on sale over 3 seconds: the button stays busy until it returns or times out ("Couldn't put it on sale just now. Your draft is saved. Try again.") | Try again |
| Phone / tablet / desktop | As product-form Q19: phone one step per screen with the sticky bar (save line above Put on sale / Next); `md:` steps as a left rail, save line under the title; `lg:` form and buyer preview side by side | — |

Not on a draft: the device draft notice, the "Leave without saving?" sheet (the server holds it,
product-form Q10 replaced by R1) and Archive (Remove takes its place, R9).

## State matrix — S3 "Almost there" sheet
| State | What the person sees | Action |
|---|---|---|
| First use | Title "Almost there"; "Buyers need {n} more {thing/things} before this can go on sale on Bhendi-Bazaar.Com."; one line per missing item with its step and why; footer "Your draft is saved. Nothing you typed is lost." The form behind has opened the step with the first missing item | **Go to {first item}** · Keep it as a draft |
| Empty | n/a — the sheet shows only when something is missing; with nothing missing Put on sale goes on (S4) | — |
| Loading | n/a — the list comes from the draft already on screen | — |
| Partial | A field in the minimum that was refused counts as missing, with its reason as the line's hint. The save before Put on sale (R5) refused on a field outside the minimum (SKU, sale price): Put on sale stops, no sheet; the save line reads "Not saved — {n} to fix · Show" and the field shows its reason (Q20) | Show |
| Success | The seller taps Go to: sheet closes, field focused. Filling it does not reopen the sheet; Put on sale again re-checks | — |
| Retryable error | n/a — a network failure is S4's; a sheet built from the server's answer is S4 Terminal error | — |
| Terminal error | n/a — every item is fixable in the form | — |
| Refused | n/a — anyone who may add products may put one on sale (Q6); the no-address case is its own row below | — |
| Stale | n/a — rebuilt on every tap | — |
| Long content | At most seven lines (the minimum, programme Q12); each one line on a phone | — |
| Many items | All seven missing: all listed, the first is "Photo" | Go to Photo |
| Refused (no address) | Stock missing and the shop has no pickup address, so stock can't be recorded anywhere: the Stock line's hint is today's "Where is this kept? Add your shop address once." and Go to opens today's pickup address sheet, then returns to Price & stock | Go to Stock |
| Slow | The sheet opens only once Put on sale returns; until then the button is busy (S4 Slow) | — |
| Phone / tablet / desktop | Phone: bottom sheet. `md:` and `lg:` a centred dialog (today's `HandoffSheet` behaviour) | — |

## State matrix — S4 Put on sale and On sale now
| State | What the person sees | Action |
|---|---|---|
| First use | Today's success screen (product-form Q16) after the shop's first Put on sale, plus the setup list's "Add your first product" ticked (R18) and its next step "Share your shop link" | Share on WhatsApp |
| Empty | n/a — the screen follows a product that was just put on sale | — |
| Loading | Put on sale busy (button `pending`) | — |
| Partial | n/a in this part: one product, one store. Marketplaces chosen at the same time are sale-preview's | — |
| Success | "On sale now", the photo, name and price; with zero stock "Stock is 0 — it shows as out of stock until you add some."; the setup toast "Product added · {n} of 5 done" fires here now, not at the first save (R18); actions as today: Share on WhatsApp, Add another, Copy this one, View product (the prototype's "Copy link" and "Back to products" are sale-preview's, Q21) | Add another |
| Retryable error | "Couldn't put it on sale just now. Your draft is saved. Try again." under the button | Try again |
| Terminal error | Something missing that the device did not know (another device removed a photo): S3, built from the server's answer | Go to |
| Refused | Changed elsewhere since opened: the conflict notice (S2 Refused), nothing put on sale; the product was already put on sale on another device: "This is already on sale." with **View product** | View product |
| Stale | n/a — the screen shows what the server just returned | — |
| Long content | Name wraps to three lines on the success screen | — |
| Many items | n/a — one product per Put on sale here; a selection is bulk-photo-drop's | — |
| Slow | Over 3 seconds: the button stays busy; at 30 s the request's timeout says it may still land: "Still waiting. It may already be on sale — check Products before trying again." | Check Products |
| Phone / tablet / desktop | As today's success screen | — |

## State matrix — S5 "Remove this draft?" sheet
| State | What the person sees | Action |
|---|---|---|
| First use | "Remove this draft?" · "It leaves your drafts. Its photos stay in your library." | **Remove draft** · Keep it |
| Empty | n/a | — |
| Loading | Remove draft busy | — |
| Partial | n/a — removal is one act | — |
| Success | Sheet closes, toast "Draft removed", row gone, tab count down by one | — |
| Retryable error | "Couldn't remove it just now. Try again." in the sheet | Try again |
| Terminal error | n/a — a draft can always be removed (hld.md D1) | — |
| Refused | It was put on sale meanwhile on another device: "This was put on sale, so it can't be removed. Archive it instead to take it off sale." | Close |
| Stale | Already removed elsewhere: treated as success, toast "Draft removed" | — |
| Long content / Many items / Slow | n/a — a confirmation; slow is the busy button | — |
| Phone / tablet / desktop | Phone bottom sheet; `md:` up centred dialog | — |

## State matrix — S6 A draft's own page
| State | What the person sees | Action |
|---|---|---|
| First use / Success | Today's product page with a **Draft** status badge, "{n} things left before Put on sale" or "Ready to put on sale", actions **Continue** and **Remove draft…**; no "See it live", Archive or Delete. Team-made drafts: "Made by the Bhendi-Bazaar.Com team" | Continue |
| Empty | Missing fields read "Not added yet" | Continue |
| Loading | Today's page skeleton | — |
| Partial | As S1 Partial | — |
| Retryable error | Today's page error with Try again | Try again |
| Terminal error | Removed meanwhile: today's not-found page for the shop, "This product no longer exists." with Back to products | Back to products |
| Refused / Stale | Put on sale meanwhile: the page is the on-sale page on the next load | — |
| Long content / Many items / Slow | As today's product page | — |
| Phone / tablet / desktop | As today's product page | — |

## State matrix — S7 Shop home
| State | What the person sees | Action |
|---|---|---|
| First use | Setup list: "Add your first product" stays open while the shop has only drafts, with the hint "Your draft is waiting — put it on sale to finish this step." Sharing comes after (R18) | Continue (opens the newest draft) |
| Empty | No drafts: no drafts line | — |
| Loading | Today's home skeleton | — |
| Partial | n/a — the line is a count, shown whole or not at all | — |
| Success | In "Needs you now": "{n} drafts to finish" (one: "1 draft to finish"), opening Drafts. The home's product count reads "{n} on sale · {m} drafts" | Open Drafts |
| Retryable error | Today's home error | Try again |
| Terminal error / Refused | n/a — the home reads counts only; nothing to correct or refuse | — |
| Stale | Counts refresh with the page; no age shown | — |
| Long content | n/a — a count | — |
| Many items | "238 drafts to finish" — the count, never the list | Open Drafts |
| Slow | Skeleton | — |
| Phone / tablet / desktop | As today's home | — |

## State matrix — S8 "Carry on?" notice
| State | What the person sees | Action |
|---|---|---|
| First use | Once, on this device, when a pre-release unsaved new product is found: "We kept a product you were making on this device — carry on?" | **Carry on** · Discard |
| Empty | No such device draft: nothing shows | — |
| Loading | Carry on busy while the draft is made | — |
| Partial | Its photos were device-only and not uploaded: the draft is made with what was typed, and the notice says "Its photos weren't uploaded — add them again." | Add photos |
| Success | The form opens on the new draft, save line "Draft saved just now"; the notice never returns | — |
| Retryable error | "Couldn't make the draft just now. Try again." The device copy stays | Try again |
| Terminal error | The kept copy can't be read: "We couldn't read what was kept on this device." and it is discarded | Close |
| Refused | A member without add rights: the notice does not show | — |
| Stale | n/a — shown once | — |
| Long content / Many items / Slow | n/a — one device draft per shop per device | — |
| Phone / tablet / desktop | Same notice, full width above the list | — |

## State matrix — S9 Team form for a shop
Today's admin form and its states (product-form R10–R12), with these differences: the save line
and S3 as in S2; its primary is **Put on sale for shop** (today's words); the shop sees team drafts
as in S1 and S6; the admin's products list gains the same **Drafts** tab. Every other state is the
shop's, above.

## Copy deck
**Lists and home**
- Tabs: "On sale · {n}" · "Low stock" · "Sold out" · "Drafts · {n}" · "Archived"
- Row: "Untitled" · "{n} things left" / "1 thing left" · "Ready to put on sale" · "from batch of {d MMM}" · "Made by the Bhendi-Bazaar.Com team" · "Changed {time ago}" · **Continue**
- Row menu (draft): "Continue" · "Remove draft…"
- Missing item names: "Photo" · "Name" · "Category" · "Price" · "Stock" · "Packed weight" · "Description"
- Footer: "Drafts are saved as you go and open on any phone or computer you sign in on. Continue picks up where you left off. Buyers see nothing until you tap Put on sale."
- Empty list, no products: "No products yet" · "Add your first product. It stays a draft until you put it on sale."
- On-sale badge: "On sale" (was "Live")
- Empty: "No drafts. A product you start is kept here until you put it on sale."
- Home: "{n} drafts to finish" / "1 draft to finish" · count "{n} on sale · {m} drafts"
- Setup hint: "Your draft is waiting — put it on sale to finish this step."
- Draft page badge: "Draft" · "{n} things left before Put on sale" · empty field "Not added yet" · removed "This product no longer exists." · **Back to products**

**The form**
- Offline detail: "Your typing and {n} photos wait on this phone." / "Your typing and 1 photo wait on this phone."
- Put on sale elsewhere: "This was put on sale on another device. Your changes here aren't saved yet." · **Open product**
- Save line: "Saved as you go once you start" · "Saving…" · "Draft saved just now" · "Draft saved {n} minutes ago" · "Not saved yet — we'll keep trying." · "Not saved — {n} to fix · Show"
- Photo tile: "Uploading" · "Waiting to upload" · "Couldn't upload · Try again" · refused files use today's media manager words, with "Remove"
- Conflict: "{who} changed this product {when}. You're seeing the newest copy, with your own changes put back and marked. Check them, then carry on." · field mark "Your change"
- Removed elsewhere: "This draft was removed on another device." · **Back to drafts**
- Refusals: "{sku} is already used by "{product}" in your shop. Pick another, or leave it empty." · "We couldn't read this price. Type it in rupees, like 899." · "The sale price must be below the price."
- Review, zero stock: "Stock is 0 — it shows as out of stock until you add some."
- Primary: **Put on sale** · team **Put on sale for shop**

**Put on sale**
- Sheet: "Almost there" · "Buyers need {n} more things before this can go on sale on Bhendi-Bazaar.Com." / "Buyers need 1 more thing …" · **Go to {item}** · "Keep it as a draft" · "Your draft is saved. Nothing you typed is lost."
- Item hints: Photo "the one buyers see first" · Name "what buyers search for" · Category "so buyers can find it" · Price "what buyers pay" · Stock "zero is fine, it shows as out of stock" · Packed weight "so shipping can be priced" · Description "what it is, what it's made of, its size"
- Offline: "You're offline. This goes on sale when the connection is back — keep this screen open." · **Cancel**
- Failure: "Couldn't put it on sale just now. Your draft is saved. Try again." · timeout "Still waiting. It may already be on sale — check Products before trying again."
- Already: "This is already on sale." · **View product**
- Setup toast (now at Put on sale): "Product added · {n} of 5 done" (unchanged words)
- Success: "On sale now" · "Stock is 0 — it shows as out of stock until you add some." · rest as today

**Remove**
- "Remove this draft?" · "It leaves your drafts. Its photos stay in your library." · **Remove draft** · "Keep it" · toast "Draft removed" · "Couldn't remove it just now. Try again." · "This was put on sale, so it can't be removed. Archive it instead to take it off sale."

**Carry on**
- "We kept a product you were making on this device — carry on?" · **Carry on** · "Discard" · "Its photos weren't uploaded — add them again." · "Couldn't make the draft just now. Try again." · "We couldn't read what was kept on this device."

**Team**
- History: "Bhendi-Bazaar.Com team put this on sale · {reason}"

## Decisions this UX raised
Logged in [decisions.md](decisions.md) as Q14–Q21.

## Sign-off
Signed off by owner, 2026-12-13 — all seven ai-listing parts together (next-steps.md, Stage 1).
