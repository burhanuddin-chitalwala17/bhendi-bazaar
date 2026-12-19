import { describe, it, expect } from "vitest";
import {
  formPricing, mrpAfterPriceChange, newListingMrp, pricingForForm, resolvePricing, sheetPricing, storedChannelMrp,
} from "@server/catalog/product-pricing.types";

const stored = (price: number, mrpPaise: number | null, markdownPaise: number | null = null) => ({ price, mrpPaise, markdownPaise });

describe("what the form opens with", () => {
  it("shows the price as the MRP when there is no gap", () => {
    expect(pricingForForm(stored(50_000, null))).toEqual({ mrp: 50_000, sale: null });
    expect(pricingForForm(stored(50_000, 50_000))).toEqual({ mrp: 50_000, sale: null });
  });
  it("shows a legacy gap as MRP and sale: MRP 600, sold at 500", () => {
    expect(pricingForForm(stored(50_000, 60_000))).toEqual({ mrp: 60_000, sale: 50_000 });
  });
  it("shows a running markdown as the sale, with or without a gap", () => {
    expect(pricingForForm(stored(50_000, null, 39_900))).toEqual({ mrp: 50_000, sale: 39_900 });
    expect(pricingForForm(stored(50_000, 60_000, 45_000))).toEqual({ mrp: 60_000, sale: 45_000 });
  });
  it("ignores an MRP below the price (bad data) and a markdown that is not below it", () => {
    expect(pricingForForm(stored(50_000, 40_000))).toEqual({ mrp: 50_000, sale: null });
    expect(pricingForForm(stored(50_000, null, 50_000))).toEqual({ mrp: 50_000, sale: null });
  });
});

describe("what a save writes", () => {
  it("a new product: the MRP is the price and the stored MRP, the sale is the markdown", () => {
    expect(resolvePricing(null, { mrp: 60_000, sale: 45_000 })).toEqual({ price: 60_000, mrpPaise: 60_000, markdownPaise: 45_000 });
    expect(resolvePricing(null, { mrp: 60_000, sale: null })).toEqual({ price: 60_000, mrpPaise: 60_000, markdownPaise: null });
    expect(resolvePricing(null, { mrp: 60_000, sale: 60_000 }).markdownPaise).toBeNull();
    expect(resolvePricing(null, { mrp: 60_000, sale: 70_000 }).markdownPaise).toBeNull();
  });

  it("an unrelated edit of a legacy product writes no pricing, so buyers still pay 500 and the MRP stays 600", () => {
    for (const s of [stored(50_000, 60_000), stored(50_000, 60_000, 45_000), stored(50_000, 50_000), stored(50_000, null, 39_900)]) {
      const shown = pricingForForm(s);
      expect(resolvePricing(s, shown)).toMatchObject({ price: s.price, markdownPaise: undefined });
    }
    expect(resolvePricing(stored(50_000, 60_000), { mrp: 60_000, sale: 50_000 })).toEqual({ price: 50_000, mrpPaise: undefined, markdownPaise: undefined });
  });

  it("a stored MRP below the price is mended from what the shop was shown, a missing one is left missing, the price untouched", () => {
    expect(resolvePricing(stored(50_000, null), { mrp: 50_000, sale: null })).toEqual({ price: 50_000, mrpPaise: undefined, markdownPaise: undefined });
    expect(resolvePricing(stored(50_000, 40_000), { mrp: 50_000, sale: null })).toEqual({ price: 50_000, mrpPaise: 50_000, markdownPaise: undefined });
  });

  it("changing the MRP re-prices: it becomes the price and the stored MRP, and the sale is re-judged against it", () => {
    expect(resolvePricing(stored(50_000, 60_000), { mrp: 70_000, sale: null })).toEqual({ price: 70_000, mrpPaise: 70_000, markdownPaise: null });
    expect(resolvePricing(stored(50_000, null, 39_900), { mrp: 40_000, sale: 39_900 })).toEqual({ price: 40_000, mrpPaise: 40_000, markdownPaise: 39_900 });
  });

  it("changing only the sale: below the price it is the markdown; in a legacy gap it is the new price; none clears it", () => {
    expect(resolvePricing(stored(50_000, null), { mrp: 50_000, sale: 40_000 })).toEqual({ price: 50_000, mrpPaise: undefined, markdownPaise: 40_000 });
    expect(resolvePricing(stored(50_000, 60_000), { mrp: 60_000, sale: 55_000 })).toEqual({ price: 55_000, mrpPaise: undefined, markdownPaise: null });
    expect(resolvePricing(stored(50_000, 60_000), { mrp: 60_000, sale: 40_000 })).toEqual({ price: 50_000, mrpPaise: undefined, markdownPaise: 40_000 });
    expect(resolvePricing(stored(50_000, null, 39_900), { mrp: 50_000, sale: null })).toEqual({ price: 50_000, mrpPaise: 50_000, markdownPaise: null });
  });

  it("an old client still sending its own mrp box says the same thing in the new words", () => {
    expect(formPricing({ price: 50_000, mrp: 60_000 })).toEqual({ mrp: 60_000, sale: 50_000 });
    expect(formPricing({ price: 50_000, mrp: 60_000, salePrice: 45_000 })).toEqual({ mrp: 60_000, sale: 45_000 });
    expect(formPricing({ price: 50_000, mrp: null, salePrice: 40_000 })).toEqual({ mrp: 50_000, sale: 40_000 });
    expect(formPricing({ price: 50_000, mrp: 40_000 })).toEqual({ mrp: 50_000, sale: null });
  });

  it("never changes what a buyer pays without the shop changing a figure it was shown (randomised)", () => {
    let seed = 7;
    const next = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
    for (let i = 0; i < 4000; i++) {
      const price = 100 + next(100_000);
      const mrp = [null, price, price + 1 + next(50_000), 1 + next(price)][next(4)];
      const markdown = next(2) ? 1 + next(price - 1 || 1) : null;
      const s = stored(price, mrp, markdown !== null && markdown < price ? markdown : null);
      const shown = pricingForForm(s);
      const write = resolvePricing(s, shown);
      // the buyer's price: markdown if running else price
      const before = s.markdownPaise ?? s.price;
      const afterPrice = write.price;
      const afterMarkdown = write.markdownPaise === undefined ? s.markdownPaise : write.markdownPaise;
      const after = afterMarkdown !== null && afterMarkdown < afterPrice ? afterMarkdown : afterPrice;
      expect(after).toBe(before);
      const afterMrp = Math.max(write.mrpPaise ?? s.mrpPaise ?? afterPrice, afterPrice);
      expect(afterMrp).toBe(Math.max(s.mrpPaise ?? s.price, s.price));
    }
  });
});

describe("what a channel is told", () => {
  it("is never below the price, and a new listing never lacks one", () => {
    expect(storedChannelMrp({ price: 50_000, mrpPaise: 60_000 })).toBe(60_000);
    expect(storedChannelMrp({ price: 50_000, mrpPaise: 40_000 })).toBe(50_000);
    expect(storedChannelMrp({ price: 50_000, mrpPaise: null })).toBeNull();
    expect(newListingMrp({ price: 50_000, mrpPaise: null })).toBe(50_000);
    expect(newListingMrp({ price: 50_000, mrpPaise: 60_000 })).toBe(60_000);
  });
});

describe("the sheet and the bulk price edit", () => {
  it("a new row stores its typed MRP as price and MRP", () => {
    expect(sheetPricing(null, 60_000)).toEqual({ price: 60_000, mrpPaise: 60_000 });
  });
  it("a row that repeats a legacy product's MRP keeps its selling price", () => {
    expect(sheetPricing({ price: 50_000, mrpPaise: 60_000 }, 60_000)).toEqual({ price: 50_000, mrpPaise: 60_000 });
    expect(sheetPricing({ price: 50_000, mrpPaise: null }, 50_000)).toEqual({ price: 50_000, mrpPaise: 50_000 });
  });
  it("any other figure is a deliberate re-pricing", () => {
    expect(sheetPricing({ price: 50_000, mrpPaise: 60_000 }, 70_000)).toEqual({ price: 70_000, mrpPaise: 70_000 });
    expect(sheetPricing({ price: 50_000, mrpPaise: 60_000 }, 50_000)).toEqual({ price: 50_000, mrpPaise: 50_000 });
  });
  it("a bulk price edit moves an MRP that was the price, keeps a gap, never invents one", () => {
    expect(mrpAfterPriceChange(50_000, 50_000, 55_000)).toBe(55_000);
    expect(mrpAfterPriceChange(50_000, 60_000, 55_000)).toBe(60_000);
    expect(mrpAfterPriceChange(50_000, 60_000, 65_000)).toBe(65_000);
    expect(mrpAfterPriceChange(50_000, null, 55_000)).toBeNull();
  });
});

describe("an edit never carries a hidden stored MRP (review finding)", () => {
  it("lowering the MRP of a product whose MRP equals its price re-prices it, and raising it does too", () => {
    const s = stored(50_000, 50_000);
    expect(resolvePricing(s, { mrp: 40_000, sale: null })).toEqual({ price: 40_000, mrpPaise: 40_000, markdownPaise: null });
    expect(resolvePricing(s, { mrp: 60_000, sale: null })).toEqual({ price: 60_000, mrpPaise: 60_000, markdownPaise: null });
  });

  it("a form payload with no mrp field reads its price as the MRP", () => {
    expect(formPricing({ price: 40_000, salePrice: null })).toEqual({ mrp: 40_000, sale: null });
  });

  it("a legacy gap can still be moved to a lower MRP, because the form no longer sends the old one", () => {
    expect(resolvePricing(stored(50_000, 60_000), { mrp: 50_000, sale: null }).price).toBe(50_000);
    expect(resolvePricing(stored(50_000, 60_000), { mrp: 55_000, sale: null })).toEqual({ price: 55_000, mrpPaise: 55_000, markdownPaise: null });
  });
});
