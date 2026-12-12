# Spec — ai-listing-assist

- **Summary:** From a seller's photos and a few words, the product's name, description and key points are written for them to check, with what buyers will still ask shown beside it
- **Status:** Draft
- **Domain:** content, catalog
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-12
- **References:** [decisions.md](decisions.md), [../decisions.md](../decisions.md), [../spike.md](../spike.md), trd.md, [listing-drafts](../listing-drafts/), [product-form](../../own-store/product-form/), [ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0076](../../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
A "Write it for me" action in the product form. The seller adds photos, types a few words in
whatever language they think in, and gets a name, a description and key points in English
(programme Q3) to read, change and keep. It writes into the draft (listing-drafts).

## Why
Our sellers work from home and are new to selling online. They want to list fast, and a blank
description box is where they stop or write one line. Buyers decide on details: what it is
made of, its size, how to care for it. Writing the first draft for the seller makes the detailed
listing the quick one, and showing what buyers will still ask teaches what a good listing holds
without a tutorial.

## Requirements
- R1 — From the "What it is" step, once the product has at least one photo, the seller can ask
  for a draft. Their own notes are optional and may be typed in English, Hindi, Gujarati, Urdu or Hinglish (programme Q3).
- R2 — The draft holds a name, a description, up to five key points and a suggested category
  (Q1). A category is only ever one the platform already has.
- R3 — The draft says only what the photos show or the seller wrote. It never invents a
  material, a size, a brand, a quantity or a claim ("handmade", "pure silk", "original").
- R4 — It never fills price, MRP, stock, weight, brand, barcode, SKU or the product type's
  questions (Q2, Q3). Those stay the seller's.
- R5 — An empty field takes the draft. A field the seller has already filled is never replaced
  without their say; the draft is offered beside it (Q8).
- R6 — Every field the draft filled is marked as written for them until the seller changes it or
  taps Go live. The Review step lists the marked fields. Marks advise; they never block Go live (Q7).
- R7 — Alongside the draft the seller sees up to three things buyers will want to know that the
  photos and notes did not say ("Size", "Fabric", "Wash care"), each taking them to where it is
  answered (Q17).
- R8 — It works on a new product and on an existing one (Q9).
- R9 — When the draft cannot be written — the service is slow or down, the photo was refused,
  the answer made no sense — the seller is told in plain words, and the form is exactly as it
  was. Nothing typed is lost.
- R10 — A shop may have 50 products drafted a day (programme Q4). The seller sees how many remain once few are
  left, and when none remain, when they come back.
- R11 — The platform stops all drafts once its monthly spend reaches ₹5,000 (programme Q6); a
  seller then sees that the feature is resting, not an error.
- R12 — What each draft cost is recorded against the shop, in paise.
- R13 — Whether a shop may use it follows the one feature check every paid feature uses; it is free
  for now, behind its own switch (programme Q5).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — A seller with one photo of a kurta and the note "cotton, M L XL, hand block print" gets a
  name, a description and key points that mention cotton, the sizes and the print, and nothing
  the note and photo did not say.
- A2 — Notes typed in Hindi, Gujarati, Urdu or Hinglish produce the same English draft.
- A3 — With a name already typed, the name is not replaced; the suggested one is offered beside it.
- A4 — Drafted fields are marked; editing one removes its mark; the Review step lists those
  still marked; Go live works with marks present.
- A5 — With the service down, the seller reads one plain sentence, every field holds what it held
  before, and they can finish the product by hand.
- A6 — Price, stock, weight, brand and the type's questions are untouched by any draft.
- A7 — At the shop's daily limit the action explains the limit and when it resets; it is never
  greyed out ([ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)).
- A8 — Each draft's cost appears against the shop in paise.
- A9 — With a photo the service refuses, the seller is told the photo could not be used and is
  asked for another; no other model is tried.

## Scope
- **Outcome:** a seller with photos gets a checked, detailed English listing without writing it.
- **In:** R1–R13, A1–A9. Has UI: `ux-start` next.
- **Later:** product-type questions from permitted answers (Q3), an admin spend screen (Q12).
  Voice notes, bulk and drafts are sibling subfeatures (programme Q1).

## Open questions
Q14, Q15 (TRD).
