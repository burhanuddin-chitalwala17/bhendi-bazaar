/**
 * "Unusual for {category}" (bulk-photo-drop D8, programme Q18): an amount far outside what the category sells for asks to be
 * typed again, and is never refused. Pure: the caller reads the range. Amounts are paise (Invariant 3).
 */

/** A category needs this many products on sale before its own range is trusted. */
export const PRICE_SENSE_MIN_PRODUCTS = 20;
/** Below a third of the lower, or above three times the upper, of the 5th to 95th percentile. */
export const PRICE_SENSE_FACTOR = 3;
/** Without a range of its own, a price below ₹10 or above ₹1,00,000 is unusual. */
export const FALLBACK_LOW_PAISE = 1_000;
export const FALLBACK_HIGH_PAISE = 10_000_000;

export interface PriceRange {
  products: number;
  /** 5th percentile of on-sale prices, paise. */
  low: number;
  /** 95th percentile, paise. */
  high: number;
}

export function isUnusualPrice(paise: number, range: PriceRange | null | undefined): boolean {
  if (range && range.products >= PRICE_SENSE_MIN_PRODUCTS) return paise < range.low / PRICE_SENSE_FACTOR || paise > range.high * PRICE_SENSE_FACTOR;
  return paise < FALLBACK_LOW_PAISE || paise > FALLBACK_HIGH_PAISE;
}
