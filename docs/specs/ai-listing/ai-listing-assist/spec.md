# Spec — ai-listing-assist

- **Summary:** From a seller's photos and a few words, a name, description and key points are suggested for them to check, with what buyers will still ask shown beside them
- **Status:** Draft
- **Domain:** content, listing, catalog
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **References:** [decisions.md](decisions.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), [../spike.md](../spike.md), trd.md, [listing-drafts](../listing-drafts/), [product-form](../../own-store/product-form/), [ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0076](../../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md)

> Requirements and product approach only. Technical approach lives in trd.md. A **suggestion** is
> what the platform wrote; a **draft** is a product not yet on sale (programme Q34).

## What this feature is
A "Write it for me" action in the product form. The seller adds photos, types a few words in
English, Hindi, Gujarati, Urdu or Hinglish, and gets a suggested name, description and key points in
English to read, change and keep (programme Q3). Suggestions are written into the product, a draft
or one already on sale.

## Why
Our sellers work from home and are new to selling online. They want to list fast, and a blank
description box is where they stop or write one line. Buyers decide on details: what it is made of,
its size, how to care for it. Writing the first version for the seller makes the detailed listing
the quick one, and showing what buyers will still ask teaches what a good listing holds.

## Requirements
- R1 — From the "What it is" step the seller can ask for a suggestion. With no photo yet, the action
  explains that it needs one; it is never greyed out. Their notes are optional.
- R2 — A suggestion holds a name, a description, up to five key points and a category (Q1). The
  category is only ever one the platform already has.
- R3 — A suggestion says only what the photos show or the seller wrote. It never invents a material,
  a size, a brand, a quantity or a claim ("handmade", "pure silk", "original").
- R4 — A suggestion never fills price, MRP, stock, weight, brand, barcode, SKU or the product type's
  questions (Q2, Q3).
- R5 — A suggestion fills only fields still empty when it arrives, so nothing the seller typed,
  before or during the wait, is replaced. For a filled field it is offered beside it with "Use this"
  (Q8).
- R6 — Every field a suggestion filled is marked until the seller changes it, puts the product on
  sale, or saves a product already on sale. The Review step lists the marked fields. Marks never
  block (Q7).
- R7 — Beside the suggestion the seller sees up to three of the questions the product's type and
  channels still ask, in the order readiness ranks them, each taking them to where it is answered.
  With none left, nothing is shown (Q17).
- R8 — It works on a draft and on a product already on sale (Q9).
- R9 — When no suggestion can be made — the service is slow or down, the photo was refused, the
  answer made no sense — the seller is told in plain words and the form is exactly as it was.
- R10 — A shop may have suggestions for 50 products a day and a monthly allowance (programme Q4,
  Q29); three suggestions on one product count as one (programme Q31). With five or fewer left the
  seller sees how many; with none, that the count resets at midnight.
- R11 — When the platform's monthly limit is reached, or the switch is off, the action says that
  suggestions are resting and when they return, and everything else in the form works (programme
  Q6, Q32).
- R12 — Each call's outcome and cost are recorded against the shop, in paise (programme Q23).
- R13 — The feature is on for every shop, including shops that join later, and can be switched off
  for all (programme Q5).
- R14 — A suggestion never contains a phone number, email, UPI id, social handle or link, even when
  the notes or a photo do (programme Q35).
- R15 — Before release, the privacy notice says that product photos and notes are sent to an AI
  provider to write suggestions, and the provider's terms are confirmed not to train on them (Q18).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — On a fixed set of 20 real products chosen and judged by the owner, no suggestion invents a
  material, size, brand or claim, and every suggestion mentions what the notes stated.
- A2 — The same 20, with notes typed in Hindi, Gujarati, Urdu and Hinglish, meet A1 in English.
- A3 — With a name already typed, the name is not replaced; the suggested one is offered beside it.
  A field the seller types into while waiting is kept.
- A4 — Suggested fields are marked; editing one removes its mark; the Review step lists those still
  marked; Put on sale works with marks present.
- A5 — On a product already on sale, a suggestion fills only empty fields, and saving clears its marks.
- A6 — With the service down, the seller reads one plain sentence, every field holds what it held,
  and they can finish by hand.
- A7 — Price, MRP, stock, weight, brand, barcode, SKU and the type's questions are untouched.
- A8 — A suggested category is always one of ours; the questions shown beside it are the type's
  unanswered ones, and a product with none shows none.
- A9 — Notes holding "call 98xxxxxx10" give a description without the number.
- A10 — At five left the count shows; at none the action explains the reset; it is never greyed out.
  Three tries on one product use one of the 50.
- A11 — With the monthly limit reached or the switch off, the action says suggestions are resting,
  and the rest of the form works.
- A12 — With a photo the service refuses, the seller is asked for another; no other model is tried.
- A13 — Tapping "Write it for me" before any photo explains that a photo is needed.
- A14 — Each call appears in the saved query with its shop, outcome and cost in paise.

## Scope
- **Outcome:** a seller with photos gets a checked, detailed English listing without writing it.
- **In:** R1–R15, A1–A14. Has UI: `ux-start` next, after listing-drafts.
- **Later:** product-type questions answered from permitted answers (Q3), an admin spend screen
  (Q12). Voice, bulk and drafts are sibling subfeatures (programme Q1).

## Open questions
Q19; programme Q29, Q36.
