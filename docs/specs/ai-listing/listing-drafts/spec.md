# Spec — listing-drafts

- **Summary:** A new product stays a draft, on any device, until the seller taps Go live once it holds what BBC needs
- **Status:** Draft
- **Domain:** catalog
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-12
- **References:** [decisions.md](decisions.md), [../decisions.md](../decisions.md), [../spike.md](../spike.md), [../hld.md](../hld.md), trd.md, [product-form](../../own-store/product-form/), [ADR-0029](../../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
A product the seller is still making is a draft. It is kept by the platform as they go, opens on
any phone or computer the shop signs in on, and is seen by no buyer until the seller taps Go live.

## Why
Today a product goes live the moment it is first saved (own-store Q16), and unsaved work lives only
on the device it was typed on. A seller who is interrupted, changes phone or clears their browser
loses the product, and one who saves early publishes a half listing. Every other part of the
ai-listing programme writes into a draft and ends at Go live, so this comes first (programme Q1, Q11).

## Requirements
- R1 — A new product is a draft from its first photo or word, whether started in the form, from
  "Copy from", or by the team for the shop. It is kept as the seller goes, with no Save to remember.
- R2 — A draft is seen by no buyer anywhere: not on the store, the shop's own store, search,
  categories, offers, auctions, feeds or marketplaces, and it can't be put in a cart or a wishlist.
- R3 — A draft opens on any device a member of the shop signs in on, as it was last left.
- R4 — Go live needs what programme Q12 lists: a photo, a name, a category, a price, stock of at
  least one (Q2), a packed weight and a description.
- R5 — Go live is always tappable. When something is missing it lists what, each item taking the
  seller to where it is filled ([ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)).
- R6 — Go live puts the product on sale on BBC at once, and it then behaves as every live product
  does today. Choosing marketplaces is go-live-preview's (programme Q10).
- R7 — A product's web address is made from its name at Go live, not when the draft was started,
  and never changes after (Q4; Invariant 4).
- R8 — The product list has a Drafts shelf, newest first, each draft showing its photo, its name or
  "Untitled", and how many things are left before Go live. The shop's home lists drafts to finish.
- R9 — A draft can be deleted. It was never on sale, so nothing else refers to it (Q3).
- R10 — A live product is edited as today: a save changes it at once, and unsaved changes are kept
  on the device (Q5).
- R11 — When the team makes a product for a shop, it is a draft too, and the team going live on the
  shop's behalf is recorded as today's team edits are (product-form Q12, Q13; Q6).
- R12 — From the first draft, the platform records when it started, when it went live, the
  minutes spent actively on it, and how it was made, so the programme's measures have a baseline
  (programme Q23; hld.md D14).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — A seller adds two photos and a name, closes the app, opens the shop on a computer, and finds
  the draft under Drafts with both photos and the name.
- A2 — A draft can't be found by a buyer: not by its name in search, not in its category, not on
  the shop's store, not by its address, not in any feed.
- A3 — With no weight, tapping Go live lists "Packed weight" and takes the seller to it; the
  product stays a draft.
- A4 — With everything in R4, Go live puts the product on sale; it appears in its category and
  search, and its address is made from the name it had at that moment.
- A5 — Renaming a draft three times before Go live gives one address, from the last name.
- A6 — Deleting a draft removes it from Drafts; its photos stay in the shop's library.
- A7 — Editing a live product's price still changes it on the first save.
- A8 — A product the team made for the shop shows under Drafts; the team's Go live appears in its
  history like a team edit.
- A9 — A draft started at 10:00, worked on for 4 minutes and gone live at 15:00 records about
  4 active minutes, not 5 hours, and was made "form".

## Scope
- **Outcome:** a product being made is never lost and never seen until the seller says it is ready.
- **In:** R1–R12, A1–A9. Has UI: `ux-start` next.
- **Later:** spreadsheet rows short of the minimum kept as drafts instead of refused (Q7); clearing
  old untouched drafts (Q8); drafts of edits to live products kept on the server (Q5).

## Open questions
None; programme Q24 (the high-level design) must be accepted before the TRD.
