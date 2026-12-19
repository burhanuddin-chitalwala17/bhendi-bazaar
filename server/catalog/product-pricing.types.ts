/**
 * The product form shows two rates: MRP and an optional sale price. Stored, there are three things:
 * `price` (the base every offer works from), `mrpPaise` and the product's own markdown offer. This is
 * the one place that maps between the views (smooth-listing decisions.md, "Price = MRP"). Pure, integer
 * paise (Invariant 3).
 *
 * `price` is never rewritten for a product whose pricing the shop did not change: a percent offer is
 * taken off `price`, so moving it moves what buyers pay.
 */

export interface StoredPricing {
  price: number;
  mrpPaise: number | null;
  /** The product's own running markdown (`mkdn_` offer), null when none runs. */
  markdownPaise: number | null;
}

const hasGap = (s: StoredPricing) => s.mrpPaise !== null && s.mrpPaise > s.price;
const runningMarkdown = (s: StoredPricing) => (s.markdownPaise !== null && s.markdownPaise < s.price ? s.markdownPaise : null);

/** The two figures the form opens with. A legacy gap (MRP 600, price 500) reads as MRP 600, sale 500. */
export function pricingForForm(stored: StoredPricing): { mrp: number; sale: number | null } {
  return {
    mrp: hasGap(stored) ? (stored.mrpPaise as number) : stored.price,
    sale: runningMarkdown(stored) ?? (hasGap(stored) ? stored.price : null),
  };
}

const below = (limit: number, value: number | null | undefined): value is number => value !== undefined && value !== null && value > 0 && value < limit;

/**
 * A payload from before the form dropped its MRP box (price 500, mrp 600) says the same thing in the new
 * words: MRP 600, sold at 500. Anything else is the form's own two figures.
 */
export function formPricing(input: { price: number; salePrice?: number | null; mrp?: number | null }): { mrp: number; sale: number | null } {
  if (input.mrp !== undefined && input.mrp !== null && input.mrp > input.price) {
    return { mrp: input.mrp, sale: below(input.price, input.salePrice) ? input.salePrice : input.price };
  }
  return { mrp: input.price, sale: below(input.price, input.salePrice) ? input.salePrice : null };
}

export interface PricingWrite {
  /** The base price to store. */
  price: number;
  /** The MRP to store; undefined leaves the stored one. */
  mrpPaise: number | undefined;
  /** The markdown to set (null clears it); undefined leaves it alone. */
  markdownPaise: number | null | undefined;
}

/**
 * What a save writes.
 *
 * - A new product, or an MRP the shop changed: the MRP becomes the price and the stored MRP, the sale
 *   price the markdown.
 * - Both figures as the form showed them, on a product whose stored MRP is sound: nothing about pricing
 *   is written, so a legacy product's price, MRP and offers come through an unrelated edit untouched.
 * - The same, but the stored MRP is below the price: the MRP the shop is looking at is written (the price
 *   stays, so buyers pay what they paid). A missing MRP stays missing.
 * - MRP as shown, sale changed: below the stored price it is the markdown; between the price and the MRP
 *   (a legacy gap) it is the new price; none clears the sale and sells at the MRP.
 */
export function resolvePricing(stored: StoredPricing | null, form: { mrp: number; sale: number | null }): PricingWrite {
  const sale = below(form.mrp, form.sale) ? form.sale : null;
  const restate: PricingWrite = { price: form.mrp, mrpPaise: form.mrp, markdownPaise: sale };
  if (!stored) return restate;

  const shown = pricingForForm(stored);
  if (form.mrp !== shown.mrp) return restate;
  // A missing MRP stays missing on an edit that did not change it: a linked marketplace listing keeps its
  // own MRP and may fill the product's (Flipkart's price update, `fillFromMarketplace`). Only an MRP below
  // the price is mended, to the figure the shop was shown; channels already read it as max(mrp, price).
  const mended = stored.mrpPaise !== null && stored.mrpPaise < stored.price;
  if (sale === shown.sale) {
    return mended
      ? { price: stored.price, mrpPaise: shown.mrp, markdownPaise: undefined }
      : { price: stored.price, mrpPaise: undefined, markdownPaise: undefined };
  }
  if (sale === null) return restate;
  if (sale < stored.price) return { price: stored.price, mrpPaise: undefined, markdownPaise: sale };
  return { price: sale, mrpPaise: undefined, markdownPaise: null };
}


/** The MRP a marketplace price update carries: the stored one, never below the price; none stays none (the channel keeps its own). */
export const storedChannelMrp = (p: { price: number; mrpPaise: number | null }): number | null =>
  p.mrpPaise === null ? null : Math.max(p.mrpPaise, p.price);

/** The MRP a brand-new marketplace listing carries: the stored one, else the price, so a new listing never lacks one. */
export const newListingMrp = (p: { price: number; mrpPaise: number | null }): number => storedChannelMrp(p) ?? p.price;

/**
 * Where the MRP goes when something that knows only a price sets it (a bulk edit). A product selling at
 * its MRP moves with it; one with a gap above its price keeps the gap until the price passes it; none
 * stored stays none. `bulkSetPriceIn` writes the same rule in SQL.
 */
export function mrpAfterPriceChange(oldPrice: number, oldMrp: number | null, newPrice: number): number | null {
  if (oldMrp === null) return null;
  if (oldMrp === oldPrice) return newPrice;
  return Math.max(oldMrp, newPrice);
}

/**
 * What a sheet row's price cell (now the MRP) writes. A row that repeats what the product already shows
 * (including a legacy product's MRP above its price) keeps the stored price; any other figure is a
 * re-pricing, so it becomes both price and MRP.
 */
export function sheetPricing(stored: { price: number; mrpPaise: number | null } | null, typed: number): { price: number; mrpPaise: number } {
  if (!stored) return { price: typed, mrpPaise: typed };
  const gap = stored.mrpPaise !== null && stored.mrpPaise > stored.price;
  const shownMrp = gap ? (stored.mrpPaise as number) : stored.price;
  if (typed !== shownMrp) return { price: typed, mrpPaise: typed };
  return { price: stored.price, mrpPaise: stored.mrpPaise !== null && stored.mrpPaise >= stored.price ? stored.mrpPaise : typed };
}
