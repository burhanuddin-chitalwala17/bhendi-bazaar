# Spec — listing-drafts

- **Summary:** A new product stays a draft, on any device, until the seller puts it on sale with what Bhendi-Bazaar.Com needs
- **Status:** Draft
- **Domain:** catalog
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **References:** [decisions.md](decisions.md), [ux.md](ux.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), [../spike.md](../spike.md), trd.md, [product-form](../../own-store/product-form/), [copy-product](../../copy-product/), [ADR-0029](../../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
A product being made is a draft: kept as the seller goes, open on any device the shop signs in
on, and seen and sold to no buyer until the seller taps Put on sale.

## Why
Today a product goes on sale when first saved, and unsaved work lives only on one device: an
interrupted seller loses it, and an early save sells a half listing. Every other ai-listing part
writes into a draft, so this comes first (programme Q1, Q11). Shipped behaviour it changes is listed
in decisions.md.

## Requirements
- R1 — A product made in the form, from "Copy from" or by the team is a draft from its first change
  (opening a copy and leaving makes nothing), kept as the seller goes with no Save to remember.
- R2 — A draft is seen and sold to no buyer anywhere: not on the store, the shop's own store, search,
  categories, a sibling's colour choices, feeds or marketplaces; it can't be added to a cart, a
  wishlist, an offer or an auction, can't be linked to a marketplace listing, and checkout refuses it
  however it was reached.
- R3 — A draft opens on any device a shop member signs in on, as last saved.
- R4 — Put on sale needs what programme Q12 lists: a photo, a name, a category, a price, stock
  recorded at a location (zero allowed), a packed weight entered by the seller or the team, and a
  description. Nothing is filled in to meet it. With zero stock the seller is told the product will
  show as out of stock.
- R5 — Put on sale is always tappable. When something is missing it lists what, opening the step
  with the first missing item and taking the seller to it (product-form Q5;
  [ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)). Unsaved changes are saved
  first; with no connection it says so and waits.
- R6 — Put on sale puts the product on sale on Bhendi-Bazaar.Com at once, and it then behaves as
  every product on sale does today. Choosing marketplaces is sale-preview's (programme Q10).
- R7 — A product's web address is made from its name when it is put on sale, and never changes
  after (Q4; Invariant 4). The price it goes on sale at is the first price its history records.
- R8 — The product list has a Drafts list, newest first, each draft showing its photo, its name or
  "Untitled", and how many things are left before Put on sale. The shop's home lists drafts to
  finish. The shop's own counts show drafts apart; buyers' and the platform's counts never include
  them.
- R9 — A draft can be removed after a confirmation: it leaves the seller's lists, while its photos,
  its R12 record and the team's history of it stay (Q3). Remove takes Archive's place on a draft, and
  a product on sale never returns to being a draft.
- R10 — A product on sale is edited as today: a save changes it at once, and unsaved changes are kept
  on the device (Q5).
- R11 — When the team makes a product for a shop, it is a draft too; the team putting it on sale is
  recorded as today's team edits are (product-form Q12, Q13; Q6).
- R12 — From the first draft, each product's record holds when it started, qualified (a photo and one
  more field), was put on sale or removed; how it was made; active minutes; and the share of its
  type's questions answered at Put on sale (programme Q23; hld.md D14).
- R13 — Every product that exists at release stays on sale or archived as it was, saves as before,
  and is never asked for the minimum. The bulk sheet puts complete rows on sale and refuses the rest,
  as today, and its update by SKU never puts a draft on sale; marketplace import makes products as
  today (Q10).
- R14 — With no connection the seller sees "Not saved yet — we'll keep trying"; typing and photos
  wait on the device and are saved when it returns.
- R15 — When a save is refused (the SKU is already used in the shop, the price can't be read, the
  sale price is above the price), the reason shows at the field and the typing stays.
- R16 — When the draft was changed on another device or by another member, the seller sees "{who}
  changed this product {when}", with the newer copy and their own changes re-applied and marked
  (product-form Q11).
- R17 — An unsaved new product kept on the device from before this release is offered once: "We kept
  a product you were making on this device — carry on?", and becomes a draft if they do (Q11).
- R18 — The setup list's "add a product" is done when the first product is put on sale, and sharing
  the shop is offered after that, not after the first draft (Q12).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — A seller adds two photos and a name, closes the app, opens the shop on a computer, and finds
  the draft under Drafts with both photos and the name.
- A2 — A draft can't be found, bought or attached: not in search, its category, the shop's store, by
  its address, in a feed or among a sibling's colours; adding it to a cart, a wishlist, an offer or an
  auction fails; a marketplace listing with its SKU doesn't link to it; a cart line made by hand is
  refused at checkout.
- A3 — With no weight, Put on sale lists "Packed weight", opens that step and goes to it; the product
  stays a draft. A new draft's weight is empty, not a default.
- A4 — With everything in R4, Put on sale puts the product on sale; it appears in its category and
  search; its address comes from the name it had then; its price history starts at that price.
- A5 — With stock recorded as zero, Put on sale says the product will show as out of stock, and works.
- A6 — Renaming a draft three times and changing its price five times gives one address, from the
  last name, and one price-history entry, at Put on sale.
- A7 — Removing a draft asks first, then takes it out of Drafts; its photos stay in the library; its
  R12 record and the team's history of it stay. A draft offers Remove, not Archive; a product on sale
  offers no way back to draft.
- A8 — Editing a product on sale changes it on the first save, as today.
- A9 — A product the team made for the shop shows under Drafts; the team's Put on sale appears in its
  history like a team edit.
- A10 — Opening "Copy from" and leaving without a change makes no draft; changing one field makes one,
  with the copied description, category, answers and flags and no photos (copy-product R2, A5).
- A11 — A draft started at 10:00, worked on for 4 minutes and put on sale at 15:00 records 4 minutes
  by the 30-second rule (hld.md D14) and "form"; one removed after qualifying records its removal.
- A12 — A product on sale before the release with no weight, an empty description or no stock row is
  still on sale after it, and saves without being asked for anything new.
- A13 — A complete spreadsheet row is on sale after upload; an update by SKU to a draft's SKU leaves it
  a draft; a marketplace import makes a product on sale as today.
- A14 — Offline, a typed description and an added photo show "Not saved yet" and are saved when the
  network returns; a save with a SKU the shop already uses shows the reason at the SKU (R15).
- A15 — Two phones edit one draft; the second save shows who changed it and when, with its own changes
  re-applied.
- A16 — The shop's home shows "3 drafts to finish"; the Drafts list shows "2 things left" on a draft
  missing weight and description; the shop's product count shows drafts apart, and the store's never
  counts them.
- A17 — An unsaved new product from before the release is offered once and becomes a draft; with
  one draft and nothing on sale, "add a product" is not done, and after Put on sale it is (R18).

## Scope
- **Outcome:** a product being made is never lost and never seen or sold until the seller puts it on
  sale.
- **In:** R1–R18, A1–A17. Has UI: `ux-start` next. Two releases (Q13): first the safety work, with
  no way to make a draft; then drafts, Put on sale, the Drafts list, home and the measures.
- **Later:** spreadsheet rows short of the minimum kept as drafts (Q7); clearing old untouched drafts
  (Q8).

## Open questions
Q19 (the owner's, raised by the UX).
