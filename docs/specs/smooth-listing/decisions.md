# smooth-listing — decisions

- **Verified:** 2026-12-19

## Price = MRP

**Decided by the owner (2026-12-19):** the product form asks for one rate, the **MRP** (the printed price, the same on every channel), and an optional **sale price** below it. The separate optional MRP box is gone. One MRP everywhere; a per-channel *selling price* override is parked in `docs/BACKLOG.md`. Existing products keep what buyers pay.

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
