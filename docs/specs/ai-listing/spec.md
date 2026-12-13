# Spec — ai-listing (overview)

- **Summary:** A seller lists a product, or a whole pile of them, from photos and a few typed or spoken words, answers only what buyers still need, and taps Put on sale
- **Status:** Draft
- **Domain:** catalog, listing, content
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **Prototype:** https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN (whole programme, 25 phone screens; signed off by the owner 2026-12-13, programme Q43)
- **Next steps:** [next-steps.md](next-steps.md)
- **References:** [decisions.md](decisions.md), [hld.md](hld.md), [spike.md](spike.md), [own-store](../own-store/), [product-form](../own-store/product-form/), [bulk-catalog-upload](../bulk-catalog-upload/), [ADR-0029](../../adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md), [ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md), [ADR-0076](../../adr/0076-image-generation-goes-through-one-port-and-models-are-data.md)

> The parent of seven subfeatures. Each gets its own spec, decisions, UX and TRD when it starts;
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
- The product, not the conversation, holds the data. Chat and form edit one product, and switching
  between them loses nothing (Q2). Chat is the default for a new product; the form is one tap away
  and always leads back.
- The seller may write or speak in English, Hindi, Gujarati, Urdu or Hinglish, and the chat answers
  in theirs. Buttons, question cards and the listing itself are in English (Q3, Q27).
- Questions come as cards with tappable answers; free text and voice are the fallback (Q2, Q17).
- Anything suggested is marked until the seller changes it, puts the product on sale, or saves a
  product already on sale, and never blocks them ([ADR-0053](../../adr/0053-readiness-advises-and-never-gates.md)).
  A suggestion reaches buyers only through the seller's own Put on sale or Save.
- Price, stock, weight, sizes, quantities and every other detail that could be read two ways are
  shown back for the seller to confirm, or they are asked to type it (Q18).
- A suggestion never carries a phone number, email, UPI id, social handle or link (Q35).
- When suggestions pause — a limit reached, the service down, the feature off — the form and the
  question cards still work, because they cost nothing (Q32).
- Each step succeeds or fails on its own; a failure keeps everything done before it, and a part that
  came back is used (Q45).

## Success metrics (Q23)
Recorded from listing-drafts' first draft (hld.md D14). Each window is the 60 days after the named
subfeature's release, leaving out its first 14 days. Two kinds of comparison, never mixed:
**before and after** (M1, M4) against listing-drafts' form, measured from its release until the AI
subfeature's (Q33), with season noted; and **with and without** (M7, M10) inside one window and
**inside one shop**, counting only shops with products of both kinds, so the sellers who use
suggestions are compared with themselves.

| Id | Measure (population · numerator / denominator) | Aim |
|---|---|---|
| M1 | One product, not bulk, spreadsheet or team, copies reported apart: median of device active minutes plus assistant wait, from draft start to Put on sale; reported beside M2 and by category | 40% below the baseline; under 5 |
| M2 | Drafts qualified (a photo and one more field) at least 7 days before the window ends, bulk reported apart: share put on sale within 7 days of qualifying, removed drafts included | 70% or more |
| M3 | Products put on sale whose type asks at least one Bhendi-Bazaar.Com question: median share answered by the seller, in form or chat (copied answers reported apart; "not sure" not counted), by type | 80% or more |
| M4 | Bulk batches in the window: total batch active minutes ÷ total products put on sale from them, batches with none included | Under 2 |
| M5 | Suggested fields kept, edited or cleared, recorded at Put on sale or first save | Diagnostic, no aim; read beside M7 |
| M6 | Writing-ledger spend in the window ÷ products put on sale in it that had at least one suggestion call; bulk as batch spend ÷ that batch's products put on sale; 90th percentile per product, bulk excluded | ₹6 or less |
| M7 | Guardrail, same shop, same window: 1–2 star share of verified reviews received within 90 days of Put on sale, products whose suggested name or description was kept against products without a suggestion; read only past 200 reviews per side | No more than 3 points higher |
| M8 | New products where a suggestion was asked for, and where one was applied; chat-to-form switches and the question each came at (from listing-chat) | Read, no aim |
| M9 | Writing calls by purpose: success, timeout, refusal, dropped reply, partly dropped reply (reported apart); shops at each limit; days suggestions paused | Failures under 10% |
| M10 | Same shop, same window: order lines on orders not cancelled within 30 days of Put on sale, per product put on sale at least 30 days before the read, with against without a suggestion | No lower with |

## Rollout (Q22, Q28, Q33)
Each subfeature is built on its own branch and tested internally, then released to every seller at
once when the owner judges it ready. There is no beta, staged release or written stop rule.
listing-drafts goes out in two releases, the safety one before the one that makes drafts, and once
drafts exist a problem is fixed forward, never rolled back (listing-drafts Q9). The five AI
subfeatures share one plan feature, "AI listing", on for every shop, which can be turned off per
shop; a platform-wide off switch lives in the settings (Q41, Q42).

## Subfeatures, in order (Q1)
| Order | Subfeature | Outcome |
|---|---|---|
| 1 | [listing-drafts](listing-drafts/) | A new product stays a draft, on any device, until the seller puts it on sale with what Bhendi-Bazaar.Com needs |
| 2 | [ai-listing-assist](ai-listing-assist/) | Photos and a few words become a suggested name, description, key points and category to check |
| 3 | [bulk-photo-drop](bulk-photo-drop/) | A pile of photos becomes grouped drafts in a queue, answered across products and put on sale together |
| 4 | [listing-chat](listing-chat/) | Each product has its own guided chat, reachable from its row, that asks only what is missing |
| 5 | [sale-preview](sale-preview/) | A ready card, the buyer's-eye preview and a choice of which channels the product goes on sale on |
| 6 | [voice-input](voice-input/) | A spoken note in the seller's language feeds the same draft as typed words |
| 7 | [video-input](video-input/) | A short video, with the seller talking, gives the suggestion its details and offers its best frames as photos (Q44) |

## Open questions
None at programme level.
