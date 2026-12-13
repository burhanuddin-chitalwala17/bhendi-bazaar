# Spec — ai-listing (overview)

- **Summary:** A seller lists a product, or a whole pile of them, from photos and a few typed or spoken words, answers only what buyers still need, and taps Put on sale
- **Status:** Draft
- **Domain:** catalog, listing, content
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **References:** [decisions.md](decisions.md), [hld.md](hld.md), [spike.md](spike.md), [own-store](../own-store/), [product-form](../own-store/product-form/), [bulk-catalog-upload](../bulk-catalog-upload/), [ADR-0029](../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0076](../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md)

> The parent of six subfeatures. Each gets its own spec, decisions, UX and TRD when it starts;
> this file holds what they share and their order.

## What this is
Listing a product becomes a guided conversation instead of a blank form. The seller adds photos and
describes the product in their own words. The platform suggests the listing, asks only for what is
still missing, shows the listing as a buyer will see it, and puts it on sale when the seller taps
Put on sale. The same flow takes a pile of photos and turns them into many products at once.

## Why
Our sellers work from home and are new to selling online. They want to list quickly; buyers decide
on details. Today the detailed listing is the slow one, so sellers skip the details. This programme
makes the detailed listing the quick one, and teaches what a good listing holds by asking for it,
product by product, instead of in a tutorial.

## What every subfeature shares
- Words: a **draft** is a product not yet on sale; **Put on sale** ends it; a **suggestion** is what
  the platform wrote for the seller. The store is always **Bhendi-Bazaar.Com** (Q34).
- The product, not the conversation, holds the data. Chat and form edit one draft, and switching
  between them loses nothing (Q2). Chat is the default for a new product; the form is one tap away
  and always leads back.
- The seller may write or speak in English, Hindi, Gujarati, Urdu or Hinglish, and the chat answers
  in theirs. Buttons, question cards and the listing itself are in English (Q3, Q27).
- Questions come as cards with tappable answers; free text and voice are the fallback (Q2, Q17).
- Anything suggested is marked until the seller changes it, puts the product on sale, or saves a
  product already on sale, and never blocks them ([ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md)).
- Price, stock and packed weight are only ever what the seller said, shown back for a tap (Q18).
- A suggestion never carries a phone number, email, UPI id, social handle or link (Q35).
- When suggestions rest — a limit reached, the service down, the switch off — the form and the
  question cards still work, because they cost nothing (Q32).

## Success metrics (Q23)
Recorded from listing-drafts on (hld.md D14). The baseline is listing-drafts' form, measured for at
least four weeks and 200 products put on sale before ai-listing-assist is released (Q33). Each
window is the 60 days after the named subfeature's release, leaving out its first 14 days, and
compares products made in the same window, so season (Ramadan, Eid, weddings) affects both sides.

| Id | Measure (population · numerator / denominator) | Aim |
|---|---|---|
| M1 | One product, not bulk, spreadsheet or team: median active minutes from draft start to Put on sale, reported beside M2 and by category | 40% below the baseline; under 5 |
| M2 | Drafts with a photo and one more field: share put on sale within 7 days, removed drafts included | 70% or more |
| M3 | Products put on sale: median share of their type's Bhendi-Bazaar.Com questions answered by the seller (copied answers counted, reported apart; "not sure" not counted), by type | 80% or more |
| M4 | Bulk batches: active minutes ÷ the batch's products put on sale | Under 2 |
| M5 | Suggested fields kept, edited or cleared, recorded at Put on sale or first save | Diagnostic, no target; read beside M7 |
| M6 | All writing-ledger spend in the window ÷ products put on sale in it (mean), with the 90th percentile | ₹4 or less |
| M7 | Guardrail. Products with a suggestion applied against products without, same window: 1–2 star share of verified reviews, read only past 200 reviews per side | No higher than without |
| M8 | Adoption: new products where a suggestion was asked for, and where one was applied; chat-to-form switches and at which question | Read, no target |
| M9 | Suggestion outcomes per purpose: success, timeout, refusal, dropped parse; shops at a limit; days suggestions rested | Failures under 10% |
| M10 | Orders in the first 30 days per product put on sale, with and without a suggestion, same window | No lower with |

## Rollout (Q22, Q28)
Each subfeature is built on its own branch and tested internally until the owner is satisfied, then
released to every seller at once. There is no beta, no staged release and no written stop rule.
listing-drafts has no switch: undoing it is a release (listing-drafts Q9). The AI subfeatures have
one switch each, on for every shop, used only to turn a subfeature off.

## Subfeatures, in order (Q1)
| Order | Subfeature | Outcome |
|---|---|---|
| 1 | [listing-drafts](listing-drafts/) | A new product stays a draft, on any device, until the seller puts it on sale with what Bhendi-Bazaar.Com needs |
| 2 | [ai-listing-assist](ai-listing-assist/) | Photos and a few words become a suggested name, description, key points and category to check |
| 3 | bulk-photo-drop | A pile of photos becomes grouped drafts in a queue, answered across products and put on sale together |
| 4 | listing-chat | Each product has its own guided chat, reachable from its row, that asks only what is missing |
| 5 | sale-preview | A ready card, the buyer's-eye preview and a choice of which channels the product goes on sale on |
| 6 | voice-input | A spoken note in the seller's language feeds the same draft as typed words |

## Open questions
None at programme level.
