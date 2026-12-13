# Spec — listing-drafts

- **Summary:** A new product stays a draft, on any device, until the seller puts it on sale with what Bhendi-Bazaar.Com needs
- **Status:** Draft
- **Domain:** catalog
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **References:** [decisions.md](decisions.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), [../spike.md](../spike.md), trd.md, [product-form](../../own-store/product-form/), [copy-product](../../copy-product/), [ADR-0029](../../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
A product the seller is still making is a draft. It is kept by the platform as they go, opens on
any phone or computer the shop signs in on, and is seen and sold to no buyer until the seller taps
Put on sale.

## Why
Today a product is on sale the moment it is first saved, and unsaved work lives only on the device
it was typed on. A seller who is interrupted, changes phone or clears their browser loses the
product, and one who saves early sells a half listing. Every other part of the ai-listing programme
writes into a draft and ends at Put on sale, so this comes first (programme Q1, Q11). It changes
shipped product-form behaviour, listed in decisions.md under "Changes to shipped behaviour".

## Requirements
- R1 — A product made in the form, from "Copy from", or by the team for a shop is a draft from the
  seller's first change. A copy becomes a draft only once changed, so opening one and leaving makes
  nothing. It is kept as the seller goes, with no Save to remember.
- R2 — A draft is seen and sold to no buyer anywhere: not on the store, the shop's own store,
  search, categories, a sibling's colour choices, offers, auctions, feeds or marketplaces; it can't
  be added to a cart or a wishlist, and checkout refuses it however it was reached.
- R3 — A draft opens on any device a member of the shop signs in on, as it was last left.
- R4 — Put on sale needs what programme Q12 lists: a photo, a name, a category, a price, stock
  recorded at a location (zero allowed), a packed weight the seller entered, and a description.
  Nothing is filled in for the seller to meet it.
- R5 — Put on sale is always tappable. When something is missing it lists what, each item taking the
  seller to where it is filled ([ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)).
- R6 — Put on sale puts the product on sale on Bhendi-Bazaar.Com at once, and it then behaves as
  every product on sale does today. Choosing marketplaces is sale-preview's (programme Q10).
- R7 — A product's web address is made from its name when it is put on sale, and never changes
  after (Q4; Invariant 4). The price it goes on sale at is the first price its history records.
- R8 — The product list has a Drafts list, newest first, each draft showing its photo, its name or
  "Untitled", and how many things are left before Put on sale. The shop's home lists drafts to
  finish. Every count of products says whether it counts drafts: the shop's own counts show drafts
  apart; buyers' and the platform's counts never include them.
- R9 — A draft can be removed. It leaves the seller's lists; its photos stay in the library; what
  R12 records about it is kept (Q3). A draft is never archived, and a product on sale never returns
  to being a draft.
- R10 — A product on sale is edited as today: a save changes it at once, and unsaved changes are kept
  on the device (Q5).
- R11 — When the team makes a product for a shop, it is a draft too; the team putting it on sale is
  recorded as today's team edits are (product-form Q12, Q13; Q6).
- R12 — From the first draft, the platform records per product when it started, when it was put on
  sale or removed, how it was made (form, copy, team, spreadsheet, marketplace), the minutes spent
  actively on it, and at Put on sale the share of its type's questions answered (programme Q23, Q33;
  hld.md D14).
- R13 — Every product that exists when this is released stays on sale or archived as it was, and is
  never asked for the minimum. The bulk sheet puts complete rows on sale and refuses the rest, as
  today, and its update by SKU never puts a draft on sale; marketplace import makes products as
  today (Q10).
- R14 — When a save can't reach the platform, the seller sees "Not saved yet — we'll keep trying",
  their typing stays on the device, and it is saved when the connection returns.
- R15 — When the draft was changed on another device or by another member, the seller is told who
  and when, sees the newer copy with their own changes re-applied and marked, and nothing is lost
  (product-form Q11).
- R16 — An unsaved new product kept on the device from before this release is offered once: "We
  kept a product you were making on this phone — carry on?", and becomes a draft if they do (Q11).
- R17 — The setup list's "add a product" is done when the first product is put on sale, and sharing
  the shop is offered after that, not after the first draft (seller-onboarding R10; Q12).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — A seller adds two photos and a name, closes the app, opens the shop on a computer, and finds
  the draft under Drafts with both photos and the name.
- A2 — A draft can't be found or bought: not by name in search, in its category, on the shop's
  store, by its address, in a feed, among a sibling's colours, in an offer or an auction; adding it
  to a cart or a wishlist fails; a cart line made by hand is refused at checkout.
- A3 — With no weight, Put on sale lists "Packed weight" and takes the seller to it; the product stays
  a draft. A new draft's weight is empty, not a default.
- A4 — With everything in R4, Put on sale puts the product on sale; it appears in its category and
  search; its address comes from the name it had then; its price history starts at that price.
- A5 — With stock recorded as zero, Put on sale works and the product shows as out of stock.
- A6 — Renaming a draft three times, and changing its price five times, gives one address from the
  last name and one price history entry, at Put on sale.
- A7 — Removing a draft takes it out of Drafts; its photos stay in the library; its R12 record stays.
- A8 — Editing a product on sale changes it on the first save, as today.
- A9 — A product the team made for the shop shows under Drafts; the team's Put on sale appears in its
  history like a team edit.
- A10 — Opening "Copy from" and leaving without a change makes no draft; changing one field makes one,
  with the copied photos and answers (copy-product A5 still holds).
- A11 — A draft started at 10:00, worked on for 4 minutes and put on sale at 15:00 records 4 minutes,
  give or take the TRD's stated idle rule, and "form".
- A12 — A product on sale with zero stock before the release is still on sale after it and saves
  without being asked for anything new.
- A13 — A complete spreadsheet row is on sale after upload; an update by SKU to a draft's SKU leaves
  it a draft.
- A14 — With the network off, the seller types a description, sees "Not saved yet", turns the network
  on, and finds it saved without retyping.
- A15 — Two phones edit one draft; the second save shows who changed it and when, with its own
  changes re-applied.
- A16 — The shop's home shows "3 drafts to finish"; the Drafts list shows "2 things left" on a draft
  missing weight and description.

## Scope
- **Outcome:** a product being made is never lost and never seen or sold until the seller puts it on
  sale.
- **In:** R1–R17, A1–A16. Has UI: `ux-start` next. Likely more than six units: the TRD's Delivery list
  decides whether it splits (Q13).
- **Later:** spreadsheet rows short of the minimum kept as drafts (Q7); clearing old untouched drafts
  (Q8).

## Open questions
None.
