# Spec — bulk-photo-drop

- **Summary:** A pile of photos becomes grouped drafts in a queue, answered across products and put on sale together
- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** listing, catalog, content
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **References:** [decisions.md](decisions.md), [ux.md](ux.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), [../spike.md](../spike.md), trd.md, [listing-drafts](../listing-drafts/), [ai-listing-assist](../ai-listing-assist/), [bulk-catalog-upload](../../bulk-catalog-upload/), [media-library](../../media-library/)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
"Add many products": the seller picks up to 50 photos at once. The platform sorts them into
products, writes a suggestion for each in the background, and gathers the drafts in a queue where
the seller answers what is missing — once for many products where the answer is the same — and puts
the ready ones on sale together.

## Why
A home seller's catalogue is usually a phone gallery: twenty kurtas photographed on one afternoon.
Listing them one by one is where days go. Sorting, writing and asking across products turns an
afternoon of photos into an afternoon of products. The spreadsheet upload stays for sellers who
already keep one; this is for those who don't.

## Requirements
- R1 — "Add many products" sits beside "Add product". The seller picks up to 50 photos from the
  gallery or camera; past 50 they are told the limit and keep the first 50 (programme Q14).
- R2 — Before upload the seller sees how many photos and roughly how much data they will use. Photos
  are made smaller on the phone, upload one by one with progress and retry, and carry on when the
  seller leaves the screen or reopens the app.
- R3 — The platform proposes groups, one per product, up to 20: each with its photos, a short label
  ("Blue kurta"), photos of one product in several colours proposed as one family with a product per
  colour (programme Q15), and photos it can't place in a "Not sure" group (programme Q16).
- R4 — Before anything is made, the seller can move a photo between groups, join or split groups,
  remove a photo or a group, and make a group from "Not sure". "Make 9 drafts" makes them.
- R5 — Each group becomes a draft, made "bulk", with its photos in order. A suggestion is written for
  each in the background (ai-listing-assist), and each draft appears in the queue as it is ready.
- R6 — The queue shows each product's photo, name, and state — waiting, writing, needs N things,
  ready, or couldn't be written — with a summary ("9 products · 4 ready · 5 need a detail").
- R7 — A question asked of several products is asked once, listing the products it applies to, each
  ticked; "Apply to these" answers the ticked ones. The card then says which products it changed and
  offers Undo for that answer.
- R8 — Price, MRP, stock and packed weight are entered per product or once for a ticked selection, and
  are always shown back to confirm, never suggested (programme Q18).
- R9 — Tapping a product opens it (in chat or form, as the seller last chose) and returning brings
  them back to the queue where they were.
- R10 — "Put on sale" on a selection puts on sale every chosen product that holds the minimum, on
  Bhendi-Bazaar.Com and, once sale-preview is built, on the marketplaces each is ready for (Q6, Q18;
  was: on the marketplaces from this part's first release), and leaves the others in the
  queue with what each still needs. The result says "6 on sale · 3 still need something".
- R11 — When grouping can't be done, the seller is told and every photo starts in one group to sort
  by hand; when a product's suggestion can't be written, its draft is still made, marked "write it
  yourself", and its questions still show (Q2).
- R12 — Grouping and every suggestion count against the shop's limits (programme Q4, Q29, Q38). When a
  limit is reached part-way, the remaining groups still become drafts without suggestions, the queue
  says which and why, and questions and answers keep working (Q3).
- R13 — A shop has one open batch at a time. It stays until every product in it is on sale or removed,
  or the seller closes it; closing keeps the drafts it made. It is reached from the product list's
  Drafts and from the shop's home (Q1).
- R14 — A batch's drafts are also in the Drafts list, marked with their batch.
- R15 — The batch records its active minutes, how many products it made and put on sale, and its
  spend (programme Q23, M4; hld.md D14).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — 30 photos of 9 products, two of them in three colours each, are proposed as 9 groups with the
  two colour sets as families; a photo of a bag among kurtas lands in its own group or "Not sure".
- A2 — Picking 60 photos keeps 50 and says why.
- A3 — Before upload the screen shows "30 photos · about 15 MB"; closing the app at photo 12 and
  reopening carries on from photo 13.
- A4 — Moving a photo, joining two groups and removing one all show before "Make drafts".
- A5 — Drafts appear one by one; the summary counts match the states shown.
- A6 — A fabric question for 5 kurtas is asked once; "Apply to these" with 4 ticked changes 4; Undo
  restores all 4.
- A7 — "Same price for all" on 3 colours asks to confirm ₹899 for each, and nothing is put on sale.
- A8 — Putting on sale 9 chosen products, 6 complete, puts 6 on sale and leaves 3 listed with what
  each needs.
- A9 — With grouping down, all photos are in one group to sort by hand; with one suggestion failing,
  its draft says "write it yourself" and its questions show.
- A10 — With 3 products left of the shop's month, a batch of 9 makes 9 drafts, 3 with suggestions,
  and says why the other 6 have none.
- A11 — A second "Add many products" while a batch is open opens the open batch.
- A12 — Opening a product from the queue and coming back returns to the same place.
- A13 — The batch's active minutes, products made, products put on sale and spend are in the saved
  query.

## Scope
- **Outcome:** a pile of photos becomes products on sale in one sitting.
- **In:** R1–R15, A1–A13. Has UI: `ux-start` next. Uses the question card built here and reused by
  listing-chat (programme Q1).
- **Later:** more than 50 photos or several open batches (Q7); photos shared in from WhatsApp (Q8);
  spreadsheet rows short of the minimum as drafts (listing-drafts Q7).

## Open questions
None (Q5 decided by the TRD).
