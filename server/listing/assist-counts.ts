import { istMonthName } from "@server/shared/ist-windows";

import { ASSIST_REFUSAL, type AssistRefusal, type AssistUsageDTO } from "./assist.types";

/** The pure rules of listing's per-shop product counts (ai-listing-assist D12, R10; Q21, Q23, Q32). */

export interface PriorAsk {
  askedAt: Date;
  countedAsNew: boolean;
}

/**
 * A product's ask counts as a new one unless fewer than `perProduct` unrefused asks have been made since, and
 * including, its last counted one (programme Q31). `asks` are the product's unrefused asks, in any order.
 */
export function countsAsNew(asks: readonly PriorAsk[], perProduct: number): boolean {
  const ordered = [...asks].sort((a, b) => a.askedAt.getTime() - b.askedAt.getTime());
  const lastCounted = ordered.map((ask) => ask.countedAsNew).lastIndexOf(true);
  if (lastCounted === -1) return true;
  return ordered.length - lastCounted >= perProduct;
}

export interface CountLimits {
  shopDailyProducts: number;
  shopMonthlyProducts: number;
}

export interface CountedProducts {
  today: number;
  thisMonth: number;
}

/** What refuses a new product, the month first: a refusal that says "from midnight" must be true. */
export function refusalForCounts(counted: CountedProducts, limits: CountLimits): AssistRefusal | null {
  if (counted.thisMonth >= limits.shopMonthlyProducts) return ASSIST_REFUSAL.SHOP_MONTH;
  if (counted.today >= limits.shopDailyProducts) return ASSIST_REFUSAL.SHOP_DAY;
  return null;
}

const SHOW_COUNT_AT = 5;

export function usageLeft(counted: CountedProducts, limits: CountLimits): Omit<AssistUsageDTO, "standing"> {
  const dayLeft = Math.max(0, limits.shopDailyProducts - counted.today);
  const monthLeft = Math.max(0, limits.shopMonthlyProducts - counted.thisMonth);
  const left = Math.min(dayLeft, monthLeft);
  return {
    today: counted.today,
    thisMonth: counted.thisMonth,
    dailyLimit: limits.shopDailyProducts,
    monthlyLimit: limits.shopMonthlyProducts,
    dayLeft,
    monthLeft,
    left,
    limitedBy: monthLeft < dayLeft ? "month" : "day",
    showCount: left <= SHOW_COUNT_AT,
  };
}

/** ux.md's copy deck, which the device shows as the server sends it (the sentence after it is the device's). */
export function assistRefusalMessage(reason: AssistRefusal, ctx: { dailyProducts: number; until: Date | null }): string {
  const from = ctx.until ? `1 ${istMonthName(ctx.until)}` : "the first of next month";
  switch (reason) {
    case ASSIST_REFUSAL.SHOP_DAY:
      return `You've used today's ${ctx.dailyProducts}. More from midnight.`;
    case ASSIST_REFUSAL.SHOP_MONTH:
    case ASSIST_REFUSAL.SHOP_MONEY:
      return `You've used this month's suggestions. More from ${from}.`;
    case ASSIST_REFUSAL.LISTING_MONTH:
    case ASSIST_REFUSAL.CEILING:
      return `Write it for me is paused until ${from}.`;
    case ASSIST_REFUSAL.FEATURE_OFF:
    case ASSIST_REFUSAL.PLATFORM_OFF:
      return "Write it for me isn't available right now.";
  }
}
