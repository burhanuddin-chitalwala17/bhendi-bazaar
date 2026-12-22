# Spec — smooth-listing

- **Summary:** Adding a product is quicker and clearer: honest section marks, pinned navigation, photo tiles, one MRP and one place for the optional fields
- **Status:** Implemented — `smooth-listing` branch (2026-12-19)
- **Domain:** catalog
- **Phase:** 11 — Listing: one entry, every channel
- **Verified:** 2026-12-19
- **References:** [product-form](../product-form/spec.md), [product-video](../product-video/spec.md), [ADR-0015](../../adr/0015-mobile-first-design.md), [ADR-0084](../../adr/0084-main-holds-only-finished-work-planning-lives-on-its-feature-branch.md)

> Requirements and product approach only. Why each choice was made is in [decisions.md](decisions.md).

## What this feature is
A quick fix to the add-product form: a section says truthfully whether it still needs something, the way forward never scrolls away, the photo step reads as tiles, and a product carries one printed price (the MRP) with an optional sale price.

## Why
Sellers were ticked off sections they had only left, lost the header and the Back/Next buttons as they scrolled, met three rates for one product, and found the same "More options" and a brand block repeated where they did not belong.

## Requirements
- R1 — A section tab is ticked only when every field it holds passes the product schema; a section left with something missing shows a dot; a section never opened shows nothing. More options never shows either.
- R2 — The shop bar, the `Products › Add product` row and the section tabs stay pinned on a phone, a tablet and a desktop, and the Back/Next bar stays at the bottom of the screen. Next is never blocked.
- R3 — "Copy from product" sits at the top right of the page bar, not inside the form.
- R4 — The photo step shows Front, Back and Detail tiles then "Add more", with the YouTube link closed beneath. Tapping an empty tile or "Add more" offers a camera photo, a device file or the media library, and the choice lands on that tile.
- R5 — The first photograph is the cover until the seller chooses another; a video is never the cover; the chosen cover stays through later edits.
- R6 — One "More options" tab holds every seldom-used field: brand and origin, SKU, barcode, stock alert, tags, flags and family. No other step has a "More options" disclosure.
- R7 — Details is a tab only when the chosen category has a product type; it opens on the Required filter; it holds no brand or origin block.
- R8 — The form asks for the MRP and an optional sale price below it, in one row. What a buyer pays and what a channel is told for an existing product does not change.
- R9 — Stock is entered per pickup location; a shop with none is asked to add its first warehouse.
- R10 — The weight is asked as "Weight after packaging (kg)".
- R11 — Review shows a buyer preview and a list of what is still to fix, each line opening its tab. The footer states what is left on the step on screen, and a left step's missing fields show red.
- R12 — Editing a product uses the same breadcrumb header (`Products › Edit: name`), pinned section tabs and pinned Save bar as adding one, with one "Save changes" for the whole product. Details is not a tab for a category with no product type, so no empty Details page exists.

## Product acceptance
- A1 — On a ~360px phone, scroll any step: the shop bar, breadcrumb row, tabs and Back/Next bar do not move; on a short step the Back/Next bar is at the bottom of the screen, not under the last field.
- A2 — Leave a step with a field missing: its tab shows a dot and the field is red. Fix the field: the red clears and the tab ticks.
- A3 — Tap an empty photo tile: a menu offers three sources and the photo fills that tile. The first photo carries the "Cover" badge; "Make cover" on another moves it, and adding a caption to a third does not move it back.
- A4 — Pick a category with no product type: there is no Details tab and Back/Next skip it. Pick one with a type: Details appears on the Required filter.
- A5 — Open a product whose MRP is above its price: the form shows the MRP and the lower price as the sale price. Save without touching either: price, MRP and offers are as they were. Lower the MRP of a product whose MRP equals its price: it saves at the new MRP.
- A6 — A shop with no warehouse sees "Add your first warehouse" beside the stock field; adding one shows its row with a stock box.
- A7 — On a ~360px phone, open an existing product to edit: the breadcrumb row, tabs and Save bar stay put while scrolling, and Save sits at the bottom of the screen even on a short tab. For a category with no product type there is no Details tab; a link that names Details for a field now under More options (the brand) opens More options. A refused save opens the tab holding the error, and a change re-applied over a newer version is marked on its tab.

## Scope
- **Outcome:** a shop adds a product in fewer, clearer steps, and the form never says a section is done when it is not.
- **In:** R1–R12, each with its A id above.
- **Later:** a per-channel selling price (Q14), video in the bulk upload sheet (Q15) and a custom dropdown to replace the native picker (Q16), all in [decisions.md](decisions.md).

## Open questions
None.
