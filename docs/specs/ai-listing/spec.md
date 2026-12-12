# Spec — ai-listing (overview)

- **Summary:** A seller lists a product, or a whole pile of them, from photos and a few spoken or typed words, answers only what buyers still need, and taps Go live
- **Status:** Draft
- **Domain:** catalog, listing, content
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-12
- **References:** [decisions.md](decisions.md), [spike.md](spike.md), [own-store](../own-store/), [product-form](../own-store/product-form/), [bulk-catalog-upload](../bulk-catalog-upload/), [ADR-0029](../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0076](../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md)

> The parent of six subfeatures. Each gets its own spec, decisions, UX and TRD when it starts;
> this file holds what they share and their order.

## What this is
Listing a product becomes a guided conversation instead of a blank form. The seller adds photos and
describes the product in their own language. The platform writes the listing, asks only for what is
still missing, shows the listing as a buyer will see it, and puts it on sale when the seller taps
Go live. The same flow takes a pile of photos and turns them into many products at once.

## Why
Our sellers work from home and are new to selling online. They want to list quickly; buyers decide
on details. Today the detailed listing is the slow one, so sellers skip the details. This programme
makes the detailed listing the quick one, and teaches what a good listing holds by asking for it,
product by product, instead of in a tutorial.

## What every subfeature shares
- The product, not the conversation, holds the data. Chat and form are two ways of editing one
  draft, and switching between them loses nothing (Q2).
- Chat is the default for a new product; the form is one tap away and always leads back (Q2).
- The seller may write or speak in English, Hindi, Gujarati, Urdu or Hinglish; the listing is
  written in English (Q3).
- Questions come as cards with tappable answers; free text and voice are the fallback (Q2, Q17).
- Anything the platform wrote for the seller is marked until they change it or go live, and
  never blocks them ([ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md)).
- Price, stock and packed weight are only ever what the seller said, shown back for a tap to
  confirm (Q18).
- A seller should reach Go live on a typical product in under five minutes (Q19).

## Subfeatures, in order (Q1)
| Order | Subfeature | Outcome |
|---|---|---|
| 1 | [listing-drafts](listing-drafts/) | A new product stays a draft, on any device, until the seller taps Go live once it holds what BBC needs |
| 2 | [ai-listing-assist](ai-listing-assist/) | Photos and a few words become a name, description, key points and category to check |
| 3 | bulk-photo-drop | A pile of photos becomes grouped drafts in a queue, answered across products and put live together |
| 4 | listing-chat | Each product has its own guided chat, reachable from its row, that asks only what is missing |
| 5 | go-live-preview | A ready card, the buyer's-eye preview and a choice of which channels it goes live on |
| 6 | voice-input | A spoken note in the seller's language feeds the same draft as typed words |

## Open questions
None at programme level; each subfeature keeps its own.
