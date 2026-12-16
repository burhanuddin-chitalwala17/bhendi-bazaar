import { intSetting, readSettings } from "@server/shared/env-settings";

/**
 * Listing's assistant settings (ai-listing-assist trd D10, D12; programme Q4, Q31, Q46): the
 * per-shop product counts and the notes' length. Money limits are content's (`ai-settings.ts`).
 */
const ASSIST_SETTINGS = {
  SHOP_DAILY_PRODUCTS: intSetting(50, 0, 10_000),
  SHOP_MONTHLY_PRODUCTS: intSetting(150, 0, 100_000),
  ASKS_PER_PRODUCT: intSetting(3, 1, 10),
  NOTES_MAX_CHARS: intSetting(2_000, 100, 10_000),
} as const;

export interface AssistSettings {
  shopDailyProducts: number;
  shopMonthlyProducts: number;
  asksPerProduct: number;
  notesMaxChars: number;
}

/** Read on every call; throws on a value out of bounds. */
export function assistSettings(env: Record<string, string | undefined> = process.env): AssistSettings {
  const values = readSettings(ASSIST_SETTINGS, env);
  return {
    shopDailyProducts: values.SHOP_DAILY_PRODUCTS,
    shopMonthlyProducts: values.SHOP_MONTHLY_PRODUCTS,
    asksPerProduct: values.ASKS_PER_PRODUCT,
    notesMaxChars: values.NOTES_MAX_CHARS,
  };
}
