# Spec — ai-listing-assist

- **Summary:** From a seller's photos and a few words, a name, description and key points are suggested for them to check, with what buyers will still ask shown beside them
- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** content, listing, catalog
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-23
- **References:** [decisions.md](decisions.md), [ux.md](ux.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), [../spike.md](../spike.md), trd.md, [listing-drafts](../listing-drafts/), [product-form](../../own-store/product-form/), [image-enhancement](../../image-enhancement/), [ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0076](../../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md)

> Requirements and product approach only. Technical approach lives in trd.md. A **suggestion** is
> what the platform wrote; a **draft** is a product not yet on sale (programme Q34).

## What this feature is
A "Write it for me" action in the product form. The seller adds photos, types a few words, and gets
a suggested name, description and key points in plain English to read, change and keep (programme
Q3). On a draft the suggestion is saved into it; on a product already on sale it fills the form, and
buyers see it only after the seller saves.

## Why
Our sellers work from home and are new to selling online. They want to list fast, and a blank
description box is where they stop or write one line. Buyers decide on details: what it is made of,
its size, how to care for it. Writing the first version for the seller makes the detailed listing
the quick one, and showing what buyers will still ask teaches what a good listing holds.

## Requirements
- R1 — From the "What it is" step the seller can ask for a suggestion, with optional notes in
  English, Hindi, Gujarati, Urdu or Hinglish. With no photo yet, the action explains that it needs
  one; with a photo still uploading, it waits for it and says so. It is never greyed out.
- R2 — A suggestion holds a name, a description, up to five key points and a category (Q1). The
  category is only ever one the platform already has.
- R3 — A suggestion says only what the photos show or the seller wrote, in plain English: short
  sentences, common words, no idioms or sales talk. It never invents a material, a size, a brand, a
  quantity or a claim ("handmade", "pure silk", "original").
- R4 — A suggestion never fills price, MRP, stock, weight, brand, barcode, SKU or the product type's
  questions (Q2, Q3).
- R5 — A suggestion fills only fields still empty when it arrives, so nothing the seller typed,
  before or during the wait, is replaced. For a filled field it is offered beside it with "Use this"
  (Q8).
- R6 — Every field a suggestion filled is marked until the seller changes it, puts the product on
  sale, or saves a product already on sale. The Review step lists the marked fields. Marks never
  block (Q7).
- R7 — Beside the suggestion, and also when no suggestion can be made or suggestions are paused, the
  seller sees up to three of the questions the product's type and channels still ask, in the order
  readiness ranks them, each taking them to where it is answered. With none left, nothing is shown
  (Q17).
- R8 — It works on a draft and on a product already on sale; on a product on sale nothing reaches
  buyers until the seller saves (Q9).
- R9 — While waiting the seller can keep typing or move to another step. After at most 15 seconds,
  or when no suggestion can be made — the service is slow or down, the photo was refused, the answer
  made no sense — the seller is told in plain words and the form is exactly as they left it (Q20). When
  only part comes back, the fields that passed are used and the rest are left to ask (programme Q45).
- R10 — A shop may have suggestions for 50 products a day and 150 a month, within ₹750 a month
  (programme Q4, Q29, Q38); three suggestions on one product count as one (programme Q31). With five
  or fewer left of whichever limit is lower, the seller sees how many. At the daily limit: "You've
  used today's 50. More from midnight." At a monthly limit: "You've used this month's suggestions.
  More from 1 {month}."
- R11 — When listing's monthly limit or the ₹10,000 ceiling over all AI is reached, the action says
  "Write it for me is paused until 1 {month}"; when the AI listing feature is off for the shop or the
  platform, it says "Write it for me isn't available right now". Everything else in the form works
  (programme Q6, Q30, Q32, Q41).
- R12 — Each call's outcome and cost are recorded against the shop, in paise (programme Q23).
- R13 — The AI listing plan feature is on for every shop, including shops that join later, and can be
  switched off per shop by the admin (programme Q41; the platform off switch was removed, 2026-12-23, Q47).
- R14 — A suggestion never contains a phone number, email, UPI id, social handle or link, even when
  the notes or a photo do, in any script (programme Q35).
- R15 — Before release, the privacy notice says that product photos and notes are sent to an AI
  provider to write suggestions, and the provider's terms are confirmed not to train on them (Q18).
- R16 — At Put on sale, or the first save of a product already on sale, the product's record holds
  whether a suggestion was asked for and applied, how many suggested fields were kept, edited or
  cleared, and the time spent waiting on it (programme hld.md D14).
- R17 — When the ₹10,000 ceiling is reached, image enhancement pauses too, and its own limit is
  ₹5,000 a month for all shops, counted in Indian time (programme Q30, Q36).

## Product acceptance
Judged on a phone (~360px) first. A1 and A2 use a fixed set of 20 real products with their photos
and notes, chosen and judged by the owner and kept in the repository, run three times each.
- A1 — In all 60 runs no suggestion invents a material, size, brand or claim, every fact the notes
  state is mentioned, no key-point list passes five, and the text reads in short, plain sentences.
- A2 — The same 20, with notes typed in Hindi, Gujarati, Urdu and Hinglish, meet A1 in English.
- A3 — With a name already typed, the name is not replaced; the suggested one is offered beside it. A
  field the seller types into, or a step they move to, while waiting is kept.
- A4 — Suggested fields are marked; editing one removes its mark; the Review step lists those still
  marked; Put on sale works with marks present.
- A5 — On a product already on sale, a suggestion fills only empty fields in the form; a buyer sees no
  change until the seller saves; saving clears the marks.
- A6 — With the service down, or no answer within 15 seconds, the seller reads one plain sentence,
  every field holds what it held, the three questions still show, and they can finish by hand.
- A7 — Price, MRP, stock, weight, brand, barcode, SKU and the type's questions are untouched.
- A8 — A suggested category is always one of ours; beside it are at most three of the questions the
  type and the shop's channels still ask; a product with none shows none.
- A9 — Notes holding "call 98xxxxxx10" or "९८xxxxxx१०" give a description without the number.
- A10 — At five left the count shows; at the daily limit the message names midnight, at the monthly
  limit the first of next month; the action is never greyed out. Three tries on one product use one.
- A11 — With listing's monthly limit or the ceiling reached, the action says it is paused until the
  first of next month; with the feature off, that it isn't available; the rest of the form works.
- A12 — With a photo the service refuses, the seller is asked for another; no other model is tried.
- A13 — Tapping "Write it for me" before any photo explains that a photo is needed; tapping it while a
  photo uploads waits for the upload.
- A14 — Each call appears in the saved query with its shop, outcome and cost in paise; a product put
  on sale with two suggested fields kept and one edited shows 2 kept, 1 edited, 0 cleared.
- A15 — A shop created after release has the AI listing feature on; the admin can switch it off for
  that shop.
- A16 — The privacy notice names the use of photos and notes before the feature is released.
- A17 — With the ceiling reached, image enhancement says it is paused until the first of next month.

## Scope
- **Outcome:** a seller with photos gets a checked, detailed English listing without writing it.
- **In:** R1–R17, A1–A17. Has UI: `ux-start` next, after listing-drafts.
- **Later:** product-type questions answered from permitted answers (Q3), an admin spend screen
  (Q12). Voice, bulk and drafts are sibling subfeatures (programme Q1).

## Open questions
None (Q19 decided by the TRD's first checks).
