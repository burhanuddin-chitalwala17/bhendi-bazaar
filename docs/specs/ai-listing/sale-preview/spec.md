# Spec — sale-preview

- **Summary:** A ready card, the buyer's-eye preview and a choice of which channels the product goes on sale on
- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** catalog, listing, channels
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **References:** [decisions.md](decisions.md), [ux.md](ux.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), trd.md, [listing-drafts](../listing-drafts/), [listing-chat](../listing-chat/), [product-form](../../own-store/product-form/), [channel-listings](../../marketplace-integration/channel-listings/), [shopfront-feeds](../../shopfront-feeds/), [ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
When a draft holds what Bhendi-Bazaar.Com needs, a ready card says so. Its preview shows the product
as a buyer will see it and every place it can go on sale — the store, each connected marketplace, and
the shop's feeds — with what each still needs. Put on sale sends it to the places the seller chose.

## Why
A seller new to online selling can't picture what a buyer sees, and doesn't know that Amazon or
Flipkart ask for more than our store. Seeing the product as a buyer will, and seeing which channels
are ready, turns "is this good enough?" into something they can check and fix before selling.

## Requirements
- R1 — When a draft first holds the minimum (programme Q12), a ready card appears where the seller is
  working — the chat, the form's Review step, the bulk queue — with the main photo, the name, the
  price, "Ready to put on sale", Preview and Put on sale.
- R2 — Preview opens the product as a buyer will see it on Bhendi-Bazaar.Com, from what is saved: on a
  phone as a full screen sheet, on a computer as a side panel beside the chat or form
  ([ADR-0050](../../../adr/0050-three-form-factors-on-tailwinds-own-breakpoints.md)).
- R3 — Below it, "Where it will sell" lists Bhendi-Bazaar.Com, always on; each marketplace the shop has
  connected, ticked when the product is ready for it and a listing can be made from here (programme Q10;
  today Amazon only, Q7); and
  each feed the shop has turned on (Google, Meta), shown as included with the shop's setting.
- R4 — A marketplace not ready shows what it still needs; tapping it says why it can't be ticked yet
  and offers to answer in the chat or to open its listing screen (channel-listings). It is never
  greyed out ([ADR-0053](../../../adr/0053-readiness-advises-and-never-gates.md)).
- R5 — A ready marketplace can be unticked. A marketplace the shop can't use without the Channels
  plan explains that on tap (Q3).
- R6 — Edit opens the form; Back returns to where the seller came from — the chat, the queue or the
  preview. Nothing typed is lost.
- R7 — Put on sale puts the product on sale on Bhendi-Bazaar.Com at once (listing-drafts), and starts
  a listing on each ticked marketplace the way "Put on Amazon" does today; the feeds include it at
  their next fetch.
- R8 — Afterwards the seller sees "On sale now" with the shop's share link, and each chosen
  marketplace's state in today's words (Q11): pending, live, or turned down with the marketplace's
  reason in plain words
  and two ways to fix it — answering in the chat or opening its listing screen — after which it is
  sent again. Until fixed, the product is listed under the shop home's "Needs your attention". A
  marketplace's problem never takes the product off sale on Bhendi-Bazaar.Com (hld.md D2).
- R9 — A product already on sale offers the same preview and "Where it will sell" from its page, so a
  marketplace not chosen at first can be added later (Q2).
- R10 — In the bulk queue, putting a selection on sale shows one confirmation with counts per channel
  ("6 on Bhendi-Bazaar.Com · 4 on Amazon") and no per-product choices
  (bulk-photo-drop Q6).
- R11 — The preview shows suggested fields that are still marked, and says so ("2 things we wrote for
  you haven't been checked"), without stopping Put on sale (programme Q2; ADR-0053).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — A draft that gains its packed weight, the last missing item, shows the ready card in the chat.
- A2 — Preview shows the product page as a buyer sees it, with its photo, name, price and
  description, on a phone as a full screen and on a computer beside the form.
- A3 — With Amazon missing a barcode, Amazon is unticked and says "Needs a barcode", and tapping it
  offers the chat; once answered it is ticked (Q7).
- A4 — With Google on in the shop's settings, Google shows as included; it can't be ticked per product.
- A5 — Unticking Amazon and putting on sale lists the product on Bhendi-Bazaar.Com only.
- A6 — Put on sale with Amazon ticked shows "On sale now", the share link and Amazon "sending"; when
  Amazon refuses, the product stays on sale on Bhendi-Bazaar.Com and Amazon shows the reason.
- A7 — Edit from the preview and Back returns to the preview with the change shown.
- A8 — A product on sale offers "Where it will sell", and adding Amazon later starts its listing (Q7).
- A12 — When Amazon turns the product down for its barcode, the product shows "Needs attention" with that
  reason; fixing the barcode in the chat sends it again; it stays on sale on Bhendi-Bazaar.Com.
- A9 — In the queue, 6 ready products ask one confirmation with counts per channel (Amazon the only
  marketplace counted today, Q7).
- A10 — Two unchecked suggested fields are named in the preview, and Put on sale still works.
- A11 — A shop without the Channels plan sees its marketplaces explained on tap.

## Scope
- **Outcome:** a seller sees exactly what buyers will see and where the product will sell, and sends
  it there in one tap.
- **In:** R1–R11, A1–A12. Has UI: `ux-start` next.
- **Later:** a different price per marketplace from this screen (Q4, it stays on the listing
  screens); per-product choice of feeds (Q5).

## Open questions
None.
