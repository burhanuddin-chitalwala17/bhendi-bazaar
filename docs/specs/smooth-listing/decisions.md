# Decisions — smooth-listing

- **Verified:** 2026-12-19

> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | Do the section tabs tick when the seller leaves them? | No. A tick means the schema finds nothing wrong in that section; a dot means something is missing; nothing until it has been left | Owner | 2026-12-19 | A tick for having been left told the seller a section was fine when it was not | implemented |
| Q2 | Where do the header and the Back/Next bar sit? | Both stay pinned on every form factor, and the Back/Next bar rests at the bottom of the screen even on a short step | Owner | 2026-12-19 | The seller never loses the shop bar, the tabs or the way forward | implemented |
| Q3 | Is "Copy from product" part of the form? | No. It sits at the top right of the page bar, beside a `Products › Add product` breadcrumb that replaces the big title and the progress bar | Owner (header) · Claude (breadcrumb) | 2026-12-19 | Frees the space the title and the copy card took; the tabs already show the step | implemented |
| Q4 | How is the photos step laid out? | Front, Back and Detail tiles, then "Add more"; the YouTube link closed beneath. Each empty tile offers camera, device or media library | Owner | 2026-12-19 | One glance shows what is wanted and each tile takes a photo from any source | implemented |
| Q5 | Which photo is the cover? | The first photograph, until the seller makes another the cover; a chosen cover survives later edits. Supersedes product-video R15 (a cover must be chosen) | Owner | 2026-12-19 | The seller should not have to pick a cover to save | implemented |
| Q6 | Where do the seldom-used fields go? | One "More options" tab before Review, holding brand and origin, SKU, barcode, stock alert, tags, flags and family. It never blocks | Owner | 2026-12-19 | The same disclosure on three steps confused sellers | implemented |
| Q7 | Does Details always show? | Only for a category with a product type; it opens on the Required filter; brand and origin moved to More options | Owner | 2026-12-19 | A card saying "nothing to ask" is noise, and the brand block confused sellers | implemented |
| Q8 | How many rates does a seller type? | Two: the MRP and an optional sale price below it, side by side. The separate MRP box is gone | Owner | 2026-12-19 | Three rates for one product was the confusion | implemented |
| Q9 | What does the stock field look like? | Per pickup location. With none yet, the seller is asked to add a first warehouse (the existing sheet) | Owner | 2026-12-19 | Stock already lives per location; the empty state made that visible | implemented |
| Q10 | What is "packed weight" called? | "Weight after packaging (kg)", hint "Include the box or wrapping" | Owner | 2026-12-19 | Plainer for a shopkeeper | implemented |
| Q11 | What does Review show, and what is left per step? | A buyer preview, then a list of what is still to fix (each line opens its tab). The footer says what is left on the step on screen; a left step's fields go red | Owner | 2026-12-19 | The seller sees what is left where they are | implemented |
| Q12 | Which fields are required, field by field? | Required to put on sale: one photograph, category, name, description, MRP, weight after packaging, and stock at a location. Facts a product type marks required are shown as required and never block | Owner (approved) · Claude (proposed) | 2026-12-19 | The rules the prototype showed, kept as the schema already enforces them | implemented |
| Q13 | Is a data migration needed for price = MRP? | No. See "No data migration" below | Claude · reversible | 2026-12-19 | A backfill would overwrite a marketplace's MRP on the next price push | implemented |
| Q17 | Does editing a product follow the new design? | Yes: the same breadcrumb header, pinned tabs and pinned Save bar as adding one, and Details is not a tab for a category with no product type (it used to open an empty page). Was: a cards list that opened one section at a time | Owner | 2026-12-19 | Add and edit were two designs; an empty Details page told the seller nothing | implemented |

## Parked (Later)
- Q14 — A per-channel selling price override. One MRP everywhere; a shop may later want a different selling price on a channel. Lives in `docs/BACKLOG.md` (Parked ideas).
- Q15 — Video in the bulk upload sheet (a YouTube-link column, or uploaded files). Deferred by the owner; lives in `docs/BACKLOG.md` (Parked ideas).
- Q16 — A custom dropdown to replace the browser's own picker on desktop. `ui/select.tsx` is a native select on purpose (a phone opens its own picker) and 24 screens use it, so changing it is a design-system task.

## Price = MRP — how it is stored

### The design: expand only, nothing converted

`Product.price` stays the **base every offer works from**; `Product.mrpPaise` stays; the sale price stays a `mkdn_` fixed-price offer. What changes is the *mapping* between the form's two figures and those three stored things, in one pure module: `server/catalog/product-pricing.types.ts`.

| The form's… | is stored as |
|---|---|
| MRP | `price` **and** `mrpPaise` (new products, and a product whose MRP the shop changed) |
| Sale price | the product's markdown offer (unchanged mechanism and ceiling check) |

**Why not convert legacy rows** (price 500 / MRP 600 → price 600 + a fixed-price offer of 500)? A percent offer or a platform coupon is taken *off `price`*. Moving `price` from 500 to 600 would move what buyers pay under every such offer, and would create a shop-funded offer the shop never made. There is no way to make that lossless for all offers, so nothing is converted.

**Why a legacy gap is still safe to edit.** The form opens a product with MRP above its price as *MRP 600, sale 500* (`pricingForForm`). A save that leaves both figures as shown writes **no pricing at all** (`resolvePricing`), so the price, the MRP and every offer come through an unrelated edit untouched. Only a figure the shop actually changes is written:
- MRP changed → it is a re-pricing: the new MRP becomes price and MRP, the sale is re-judged against it.
- Sale changed, MRP as shown → below the stored price it is the markdown; between the price and a legacy MRP it is the new price; empty clears the markdown.

### What a channel is told

`mrpPaise`, never below the price (`storedChannelMrp`). A **new** listing with no stored MRP is sent the price (`newListingMrp`), so a listing never lacks one; a **price update** with none stored sends none and the provider keeps its own, as before. The review screen's "MRP missing" fix no longer fires, since every product has one.

### Other writers, kept consistent

- **Create:** every new product stores `mrpPaise` = its MRP.
- **Bulk sheet:** the `price` column is headed **MRP (₹)**. A new row stores it as price and MRP. An updating row that repeats what the product already shows keeps its price; any other figure is a re-pricing (`sheetPricing`). `salePrice` is unchanged. A sheet with no `mrp` column is the only shape that ever existed, so none needs accepting.
- **Bulk price edit** (`bulkSetPriceIn`): the MRP moves with a price that *was* its MRP, keeps a gap above the price, and is never invented. The SQL `CASE` and `mrpAfterPriceChange` are the same rule; checked against each other on every fixture.
- **Old API clients** still sending `mrp` beside `price` mean the same thing in the new words (`formPricing`); the field stays accepted for them.
- **Wording:** "Add the MRP printed on the pack", "Sale price must be below the MRP", "Add the weight after packaging", sheet "MRP missing". The form's labels are unit 6's.

### No data migration (decided in review, 2026-12-19)

A first version filled every missing `mrpPaise` with the price, so no product lacked an MRP. Review caught that a missing MRP currently means "let the marketplace keep its own": Flipkart's price update uses its own MRP when none is sent, and `fillFromMarketplace` imports one only into an empty column. Filling it would overwrite a marketplace's higher MRP on the next price push and stop it being imported. So **no migration ships**: nothing is rewritten, and the code already treats a missing MRP correctly (`storedChannelMrp` sends none and the channel keeps its own; `newListingMrp` gives a *new* listing the price; the form opens such a product as MRP = price).

What a save does to a missing MRP follows the same rule: an edit that does not change the MRP leaves it missing (`resolvePricing`); a new product, or an MRP the shop changes, stores it. Every new product therefore has one.

What buyers pay and what channels are told is unchanged for every existing product, because nothing about existing rows changes at all. That is the whole proof; there is no data step to verify.

### Not proven here

- No live Amazon or Flipkart call (tests stub `fetch`, per the channels rules). One behaviour difference exists and is deliberate: a **new Amazon listing** for a product with no MRP used to be sent *without* `maximum_retail_price`; it now carries the price as the MRP.
- The edit route, the create route and the bulk-import write were checked by unit tests and type-checking, not by an end-to-end run against a database.
- The first version's migration was proven on a throwaway database, then dropped for the reason above. `tests/integration` needs the disposable database (`bhendi_bazaar_dev` / `_ci`), which this session does not have.
