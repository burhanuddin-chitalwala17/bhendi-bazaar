import { SALE_ITEM, type SaleItem } from "@server/catalog/product-draft.types";

/** The columns the minimum reads; the draft's stock is a child table, so its row count comes beside them. */
export interface SaleMinimumFacts {
  thumbnail: string | null;
  name: string | null;
  categoryId: string | null;
  price: number | null;
  weight: number | null;
  description: string | null;
}

/**
 * What a draft still lacks before Put on sale (programme Q12, listing-drafts D12), in the order a refusal lists it.
 * Pure: the command and the list rows' "things left" read this one rule. Nothing here is filled in to meet it
 * (R4): a weight is the shop's, never a default, and a stock row at zero counts as recorded (Q2).
 */
export function saleMinimum(product: SaleMinimumFacts, stockRows: number): SaleItem[] {
  const blank = (text: string | null) => text === null || text.trim() === "";
  const missing: Array<[SaleItem, boolean]> = [
    [SALE_ITEM.PHOTO, blank(product.thumbnail)],
    [SALE_ITEM.NAME, blank(product.name)],
    [SALE_ITEM.CATEGORY, product.categoryId === null],
    [SALE_ITEM.PRICE, product.price === null || product.price <= 0],
    [SALE_ITEM.STOCK, stockRows === 0],
    [SALE_ITEM.WEIGHT, product.weight === null || !(product.weight > 0)],
    [SALE_ITEM.DESCRIPTION, blank(product.description)],
  ];
  return missing.filter(([, isMissing]) => isMissing).map(([item]) => item);
}
