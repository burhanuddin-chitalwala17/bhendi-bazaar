# UX — ai-listing/sale-preview

- **Status:** Signed off
- **Verified:** 2026-12-13
- **Prototype:** the programme's, signed off (programme Q43): https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN ·
  source [../prototype/](../prototype/). Screens this part uses: **7 · Ready card** (`Ready.dc.html`),
  **8 · Preview and where it will sell** (`Preview.dc.html`), **9 · On sale now** (`OnSale.dc.html`),
  **24 · Amazon turned it down** (`AmazonRefused.dc.html`), **18 · Put a selection on sale**
  (`BulkSale.dc.html`, its per-channel counts). No new screen was drawn.
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [../decisions.md](../decisions.md),
  [../hld.md](../hld.md) D1, D2, D3, D9, [../listing-drafts/ux.md](../listing-drafts/ux.md),
  [../listing-chat/ux.md](../listing-chat/ux.md), [../bulk-photo-drop/ux.md](../bulk-photo-drop/ux.md),
  today's `BuyerPreview`, `src/components/channel/` (`put-on-marketplace.tsx`,
  `product-marketplaces.tsx`, `platform-listing-copy.ts`, `listing-copy.ts`), shopfront feeds, and
  `src/components/subscriptions/` (`LockedAction`)

> Phone first (~360px). This part adds three things to the moment of sale: a card that says the
> product is ready, the product as a buyer will see it, and where it will sell. Bhendi-Bazaar.Com is
> always on; a marketplace is a choice the seller confirms; a feed follows the shop's setting
> (programme Q10). A marketplace's trouble never touches the sale here (hld.md D2), and a draft
> never reaches a marketplace (hld.md D1): marketplaces are sent only by Put on sale or after it.
> Words: **draft**, **Put on sale**, **suggestion**, **Bhendi-Bazaar.Com** (programme Q34); a
> marketplace's own state keeps today's words ("Live on Amazon", "Pending · waiting for Amazon's
> answer"), which describe Amazon, not our act (Q11). Nothing is greyed out (ADR-0053).

**What today's channels can do, and so what this screen offers (Q7).** Of the marketplaces a shop
can connect (Amazon, Flipkart), only Amazon can have a new listing made from here; Flipkart's
products are made in Flipkart Seller Hub, then linked here by "Read again". So Amazon can be ticked;
Flipkart is listed and explains this on tap. Meesho can't be connected today, so it never appears.
Prototype screens 8 and 18 drew Flipkart as tickable: that was shape. The spec's A3, A8, A9 and R10
now say Amazon (Q7).

## Screens
| # | Screen | Route | Reached by | Serves | Prototype |
|---|---|---|---|---|---|
| P1 | Ready card | In the chat (listing-chat C7), at the top of the form's Review step | The draft first holds the minimum; opening it again while it does (Q6) | R1, R11 | 7 |
| P2 | Preview | Full-screen sheet on a phone; side panel beside the chat or form from `lg:` | **Preview** on P1 or Review; a product's page | R2, R6, R11 | 8 |
| P3 | "Where it will sell" | Below the preview in P2 | — | R3–R5 | 8 |
| P4 | A marketplace that can't be ticked | Sheet over P2 | Tapping a marketplace not ready, not creatable, without a category, a family member, or locked | R4, R5 | 8 (its "Needs a barcode" row) |
| P5 | Put on sale, to the places chosen | P2's and P1's primary | — | R7 | 8 |
| P6 | On sale now | After P5 | Put on sale | R8 | 9 |
| P7 | "Where it's selling" on a product on sale | `/org/[orgId]/products/[id]`, replacing today's "On marketplaces" section | Products → a product; home's line | R8, R9 | 24 |
| P8 | Home line | Home "Needs you now" | — | R8 | 24 (its note) |

Putting a bulk selection on sale is bulk-photo-drop's B7: one confirmation with counts per channel
and no per-product choices (R10, A9); this part supplies its Amazon count.

## Journeys
1. **Ready, preview, sell (A1, A2, A10).** In the chat, the seller confirms the packed weight →
   P1: "That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready." with the photo,
   name, "₹150 · 5 in stock", "Ready to put on sale", "2 things we wrote for you haven't been
   checked", **Preview** · **Put on sale · Bhendi-Bazaar.Com and Amazon** → **Preview** → P2 "As
   buyers will see it", the buyer preview, then "Where it will sell": Bhendi-Bazaar.Com "Always",
   Amazon "Ready" ticked, Flipkart "Made in Flipkart Seller Hub", "Google Shopping: included, as
   your shop's setting says" → **Put on sale · Bhendi-Bazaar.Com and Amazon** → P6.
2. **A marketplace not ready (A3).** P3 shows Amazon "Needs a barcode", unticked → tap → P4 "Amazon
   needs a barcode before it can be ticked." with **Answer in chat** → listing-chat C8 at that
   question ("Does it have a barcode?" — "No, it's handmade" is an answer) → saved → back in P2,
   Amazon "Ready", ticked.
3. **Untick and sell here only (A5).** Untick Amazon → the button reads **Put on sale ·
   Bhendi-Bazaar.Com** → P6 lists Bhendi-Bazaar.Com only.
4. **Edit and come back (A7, R6).** P2 → **Edit** → the form at the step for what they change →
   **Back to preview** → P2 shows the change. From the chat: Preview → Back returns to the chat at
   the ready card; from the queue: a ready row → Preview → Back returns to the queue at that row.
5. **Amazon turns it down, and the fix (A6, A12).** P6: Bhendi-Bazaar.Com "On sale", Amazon
   "Pending · waiting for Amazon's answer", "If Amazon turns it down, we'll show why on this product
   and what to fix. It stays on sale on Bhendi-Bazaar.Com either way." → later, home: "1 Amazon
   listing needs a fix" → P7: Amazon "Needs attention · 1 problem", "Amazon says: the barcode
   8901234567890 doesn't match this product in Amazon's records.", "Fix the barcode, or tell us it
   has none (handmade items often don't), and we'll send it again." → **Fix it in chat** → saved →
   Amazon "Pending…" again; the product stayed on sale here throughout.
6. **Add a marketplace later (A8).** A product on sale → P7 → Amazon "Not on Amazon yet · Add it" →
   P4 if not ready, otherwise sent → "Pending · waiting for Amazon's answer".
7. **No Channels plan (A11).** P3 shows Amazon with a lock → tap → today's plan sheet.

## State matrix — P1 Ready card
| State | What the person sees | Action |
|---|---|---|
| First use | The first time the minimum is met: the card in the chat (after the last answer) or at the top of Review: photo, name, "₹{price} · {n} in stock", "Ready to put on sale", **Preview** · **Put on sale · {where}** — the button names every place it sends, so ticked marketplaces are confirmed by the seller's own tap (programme Q10). A marketplace hint below when one still asks something: "Optional: {marketplace} also asks for {facts}. Answer now, or any time later." **Answer now** · Later | Put on sale |
| Empty | n/a — shown only when the minimum is met; until then the chat asks, and Review lists what's left (listing-drafts S3) | — |
| Loading | n/a — built from the draft already on screen | — |
| Partial | Marked suggestions remain: "{n} things we wrote for you haven't been checked" (R11), never stopping Put on sale. Zero stock: "₹{price} · 0 in stock — shows as out of stock" | Put on sale |
| Success | Put on sale → P5 → P6 | — |
| Retryable error | Put on sale's failure: listing-drafts S4's words under the card | Try again |
| Terminal error | Something removed elsewhere since (a photo): the card goes and the chat asks for it again; Review lists it | — |
| Refused | Changed elsewhere since: listing-drafts' conflict notice | Carry on |
| Stale | Shown again whenever the seller opens a draft that holds the minimum (Q6), from what is saved then | — |
| Long content | Name wraps to two lines and ends in "…" | — |
| Many items | n/a — one product; in the queue a ready row is the card's equivalent (bulk-photo-drop B4) | — |
| Slow | Put on sale busy past 3 s: listing-drafts S4 Slow | — |
| Phone / tablet / desktop | Phone: full width of the chat or Review. `md:` the same. `lg:` the same, with the preview already open beside it | — |

## State matrix — P2 Preview
| State | What the person sees | Action |
|---|---|---|
| First use | "As buyers will see it" · **Edit**; today's buyer preview (Q1) with its own words; then P3; the primary P5 | Put on sale |
| Empty | Fields not filled show as buyers would see them: absent; no cover: today's "No cover yet" | Edit |
| Loading | A skeleton of the preview while the saved copy loads | — |
| Partial | Unchecked suggestions: a line at the top, "{n} things we wrote for you haven't been checked", each opening its field (R11) | Open |
| Success | Put on sale → P6. **Edit** → the form; **Back to preview** returns here (R6) | — |
| Retryable error | "Couldn't load the preview. Try again." | Try again |
| Terminal error | The product was removed: listing-drafts' removed notice | Back to drafts |
| Refused | n/a — anyone who may edit the product may preview it | — |
| Stale | A draft with unsaved typing: saved first (a quiet draft save), then shown with "Showing what's saved". A product on sale with unsaved changes: nothing is saved by opening Preview; the unsaved values are shown, labelled "Not saved yet — buyers see the saved version" (Q12) | — |
| Long content | As today's preview: 3 lines of description, then "More" | More |
| Many items | 10 photos: today's gallery strip | — |
| Slow | Skeleton past 3 s | — |
| Phone / tablet / desktop | Phone: full-screen sheet with a sticky primary. `md:` the same, centred. `lg:` a side panel beside the chat or form, live as fields save (Q1) | — |

## State matrix — P3 "Where it will sell"
| State | What the person sees | Action |
|---|---|---|
| First use | "Where it will sell": "Bhendi-Bazaar.Com · Always"; each connected marketplace with its state; each feed on in the shop's settings: "{Feed}: included, as your shop's setting says" (tap: "Feeds follow your shop's setting. Change it in Channels." with **Go to Channels**) | Tick / untick |
| Empty | No marketplace connected, no feed on: only Bhendi-Bazaar.Com, and "Sell on Amazon too? Connect it in Channels." with **Connect** | Connect |
| Loading | Each row's state loads on its own: "Checking…" | — |
| Partial | Rows in different states: Amazon "Ready" (ticked), "Needs {facts}" (unticked), "No Amazon category for this kind of product yet", "Lists with its family"; Flipkart "Made in Flipkart Seller Hub"; a feed "Not in Google's feed: {why}" (no photo, or its category isn't sold there) | Tap a row |
| Success | Ticked rows go with Put on sale (P5) | — |
| Retryable error | A marketplace's state couldn't be read: "{marketplace}: couldn't check just now · Try again"; the rest still work | Try again |
| Terminal error | A connection that has lapsed: "{marketplace} needs reconnecting" with **Go to Channels** | Go to Channels |
| Refused | No Channels plan: each marketplace carries a lock; tap → today's plan sheet (Q3) | See plans |
| Stale | Re-checked whenever the preview opens or an answer is saved (hld.md D9: computed inline) | — |
| Long content | A need of several facts: "Needs a barcode and the brand" then "+{n} more" | — |
| Many items | Two marketplaces and two feeds at most today | — |
| Slow | "Checking…" past 3 s stays on that row only | — |
| Phone / tablet / desktop | One list at every size; on `lg:` it sits under the preview in the side panel | — |

## State matrix — P4 A marketplace that can't be ticked
| State | What the person sees | Action |
|---|---|---|
| First use | Not ready: "{marketplace} needs {facts} before it can be ticked." **Answer in chat**; on a product on sale also **Open its listing** (a draft has no listing to open, hld.md D1) | Answer in chat |
| Empty | n/a — the sheet opens only from a row that can't be ticked | — |
| Loading | n/a — built from the row's state | — |
| Partial | Some needs answered since: the sheet lists only what's left | Answer in chat |
| Success | After answering, P3 shows the row "Ready", ticked | — |
| Retryable error | n/a — the sheet shows a state already read; its actions open other screens | — |
| Terminal error | Not made from here: "Flipkart products are made in Flipkart Seller Hub. Once it's there, Read again links it here." **Open Seller Hub**. No category: "Amazon has no category for this kind of product yet. Ask us to add one — we'll tell you when it's ready." **Ask us** (today's ask-the-team flow) | Open Seller Hub / Ask us |
| Refused | A family member: "Amazon lists a family together. Put it on sale here, then put the family on Amazon from its page." (today's "Put the family on Amazon", Q13). No Channels plan: today's plan sheet instead of this one | Close |
| Stale | n/a — rebuilt each time it opens | — |
| Long content | Facts listed one per line | — |
| Many items | More than five facts: five, then "+{n} more" | — |
| Slow | n/a — no request is made by opening it | — |
| Phone / tablet / desktop | Phone bottom sheet; `md:` up a centred dialog | — |

## State matrix — P5 Put on sale, to the places chosen
| State | What the person sees | Action |
|---|---|---|
| First use / Success | The primary names where: "Put on sale · Bhendi-Bazaar.Com" or "Put on sale · Bhendi-Bazaar.Com and Amazon" → P6. Amazon is sent as today's create with the product's own details, without today's separate review step: ticking it is the seller's confirmation (Q14) | Put on sale |
| Empty | Nothing to choose: "Put on sale · Bhendi-Bazaar.Com" | Put on sale |
| Loading | Busy, as listing-drafts S4 | — |
| Partial | n/a — the sale here completes on its own; marketplaces follow in P6 (hld.md D2) | — |
| Retryable error | listing-drafts S4's failure, and its 30-second "Still waiting. It may already be on sale — check Products before trying again." | Try again |
| Terminal error | Missing items: listing-drafts S3 | Go to |
| Refused | Already put on sale on another device: "This is already on sale." with **View product**. Changed elsewhere: the conflict notice | View product |
| Stale | A ticked marketplace stopped being sendable meanwhile (not ready, plan or connection lapsed): the sale goes ahead and that marketplace isn't sent; P6 says so on its row | — |
| Long content / Many items | "Put on sale · Bhendi-Bazaar.Com and 1 more" when the names don't fit | — |
| Slow | listing-drafts S4 Slow | — |
| Phone / tablet / desktop | Sticky bottom of P2 on a phone; under P3 from `md:` | — |

## State matrix — P6 On sale now
| State | What the person sees | Action |
|---|---|---|
| First use | "On sale now", photo, name, price; "Tell your customers" with the share link and **Share on WhatsApp** · **Copy link**; "Where it's selling": Bhendi-Bazaar.Com "On sale", each chosen marketplace's state; **Add another product** · Copy this one · Back to products (Q8) | Share on WhatsApp |
| Empty | Only Bhendi-Bazaar.Com: the list has one row | — |
| Loading | Marketplace rows "Pending · waiting for {marketplace}'s answer" | — |
| Partial | Each marketplace row on its own | — |
| Success | "Copied" on Copy link; "Live on Amazon" once it is | — |
| Retryable error | Amazon couldn't be reached: today's "Couldn't reach Amazon. Try again." with **Try again** — the sale here stands | Try again |
| Terminal error | Amazon turned it down: today's "Needs attention · {n} problems" with "Amazon says: {reason}" and **Fix it in chat**; a refusal only the team can fix (no category): "Amazon has no category for this kind of product yet — we've told our team." with no fix button | Fix it in chat |
| Refused | Not sent because it stopped being sendable (P5 Stale): "Not sent to Amazon: {why}." with its fix (P4) | Fix |
| Stale | Leaving and returning: rows show their latest states | — |
| Long content | The link wraps; a long reason shows 3 lines and "Show more" | Show more |
| Many items | n/a — at most two marketplaces | — |
| Slow | Pending may last minutes: "We'll show the answer on this product." under it | — |
| Phone / tablet / desktop | Today's success screen layout; the channel list below the share card | — |

Amazon finding pages like this one is a choice, not a failure: its row reads "Amazon has pages like
this — choose one or make a new page." with **Choose** (today's create flow at that choice, Q9).

## State matrix — P7 "Where it's selling" on a product on sale
| State | What the person sees | Action |
|---|---|---|
| First use | Replaces today's "On marketplaces" section on the product's page: Bhendi-Bazaar.Com "On sale"; each marketplace in today's status words (Q11): "Not on Amazon yet · Add it", "Pending · waiting for Amazon's answer", "Live on Amazon · checked {when}", "Paused on Amazon", "Live · your last change wasn't taken", "Amazon hasn't answered. We'll look again tomorrow.", "Needs attention · {n} problems"; then each feed: "Google Shopping: included" or "Off in your shop's settings" (**Go to Channels**) or "Not in Google's feed: {why}" | Add it |
| Empty | No marketplace connected and no feed on: Bhendi-Bazaar.Com only, and "Sell on Amazon too? Connect it in Channels." | Connect |
| Loading | Rows "Checking…" | — |
| Partial | Mixed states, each on its own | — |
| Success | Add it → P4, or sent at once → Pending (R9) | — |
| Retryable error | "{marketplace}: couldn't check just now · Try again" | Try again |
| Terminal error | Turned down when sent, or found suppressed later by today's daily look ("Suppressed on Amazon: shoppers can't find or buy it"): "Amazon says: {reason}" and "Fix {what}, and we'll send it again." **Fix it in chat** · **Open Amazon listing**; after the fix it is sent again (R8). A team-only refusal: as P6, with no fix button | Fix it in chat |
| Refused | No Channels plan: lock, plan sheet on tap. Connection lapsed: today's "{marketplace} needs reconnecting; this is what it last reported" | See plans / Go to Channels |
| Stale | Today's daily look refreshes marketplace states: "checked {when}" | — |
| Long content | Reason 3 lines then "Show more" | Show more |
| Many items | n/a — at most two marketplaces and two feeds | — |
| Slow | "Checking…" | — |
| Phone / tablet / desktop | A card on the product's page at every size, as today's section | — |

Under a marketplace needing attention: "Buyers can still find and buy it on Bhendi-Bazaar.Com. A
marketplace problem never takes it off sale here." A choice of pages (Q9) shows here too until
made.

## State matrix — P8 Home line
| State | What the person sees | Action |
|---|---|---|
| First use / Success | A refusal at create joins today's line in "Needs you now": "{n} Amazon listing needs a fix" / "{n} Amazon listings need a fix: {k} hidden from shoppers" (Q10). A choice of pages waiting: "{n} products: choose their Amazon page" | Open |
| Empty | Nothing waiting: no line | — |
| Loading | With the home (listing-drafts S7) | — |
| Partial | n/a — one line per marketplace, a count | — |
| Retryable error | The home's own error | Try again |
| Terminal error / Refused | n/a — a line pointing at the product; nothing to correct or refuse here | — |
| Stale | Fixed elsewhere: the line drops on the next load of the home | — |
| Long content | n/a — the line names a count, not products | — |
| Many items | Many products: the count, opening Products filtered to "Needs fixing" (today's filter) | Open |
| Slow | Skeleton | — |
| Phone / tablet / desktop | As today's home | — |

## Copy deck
**Ready card**
- "That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready." · "Ready to put on sale" · "₹{price} · {n} in stock" · "₹{price} · 0 in stock — shows as out of stock" · "{n} things we wrote for you haven't been checked" · **Preview** · **Put on sale · {where}**
- "Optional: {marketplace} also asks for {facts}. Answer now, or any time later." · **Answer now** · "Later"

**Preview**
- "As buyers will see it" · **Edit** · **Back to preview** · "Showing what's saved" · "Not saved yet — buyers see the saved version" · "Couldn't load the preview. Try again." · today's "No cover yet" and "More"

**Where it will sell**
- "Where it will sell" · "Bhendi-Bazaar.Com" · "Always" · "Ready" · "Needs {facts}" · "Checking…" · "No Amazon category for this kind of product yet" · "Lists with its family" · "Made in Flipkart Seller Hub" · "{Feed}: included, as your shop's setting says" · "Not in {feed}'s feed: {why}" · "Feeds follow your shop's setting. Change it in Channels." · **Go to Channels** · "{marketplace}: couldn't check just now · Try again" · "{marketplace} needs reconnecting" · "Sell on Amazon too? Connect it in Channels." · **Connect**
- Sheet "{marketplace} needs {facts} before it can be ticked." · **Answer in chat** · **Open its listing** · "Flipkart products are made in Flipkart Seller Hub. Once it's there, Read again links it here." · **Open Seller Hub** · "Amazon has no category for this kind of product yet. Ask us to add one — we'll tell you when it's ready." · **Ask us** · "Amazon lists a family together. Put it on sale here, then put the family on Amazon from its page."
- Primary "Put on sale · Bhendi-Bazaar.Com" · "Put on sale · Bhendi-Bazaar.Com and {marketplace}" · "Put on sale · Bhendi-Bazaar.Com and {n} more"

**On sale now**
- "On sale now" · "Tell your customers" · **Share on WhatsApp** · **Copy link** · "Copied" · "Where it's selling" · "On sale" · "If {marketplace} turns it down, we'll show why on this product and what to fix. It stays on sale on Bhendi-Bazaar.Com either way." · "We'll show the answer on this product." · "Amazon has pages like this — choose one or make a new page." · **Choose** · "Not sent to {marketplace}: {why}." · "Amazon has no category for this kind of product yet — we've told our team." · **Add another product** · "Copy this one" · "Back to products"
- Marketplace states: today's `statusText` words (Q11)

**On the product**
- "Where it's selling" · "Not on {marketplace} yet · Add it" · "Amazon says: {reason}" · "Fix {what}, and we'll send it again." · **Fix it in chat** · **Open Amazon listing** · "Off in your shop's settings" · "Buyers can still find and buy it on Bhendi-Bazaar.Com. A marketplace problem never takes it off sale here."

**Home**
- Today's "{n} Amazon listing(s) need(s) a fix…" · "{n} products: choose their Amazon page"

## Decisions this UX raised
Logged in [decisions.md](decisions.md) as Q7–Q14.

## Sign-off
Signed off by owner, 2026-12-13 — all seven ai-listing parts together (next-steps.md, Stage 1).
