/**
 * The per-shop product counts and the usage line (ai-listing-assist D12, R10; Q21, Q23, Q32), as pure rules.
 */
import { describe, expect, it } from "vitest";
import { assistRefusalMessage, countsAsNew, refusalForCounts, usageLeft, type PriorAsk } from "@server/listing/assist-counts";
import { ASSIST_REFUSAL } from "@server/listing/assist.types";

const at = (minute: number) => new Date(Date.UTC(2027, 0, 5, 6, minute));
const ask = (minute: number, countedAsNew: boolean): PriorAsk => ({ askedAt: at(minute), countedAsNew });

describe("three asks on one product count as one (spec A10)", () => {
  it("the first ask on a product is new", () => {
    expect(countsAsNew([], 3)).toBe(true);
  });

  it("asks two and three are not new, and the fourth is (programme Q31)", () => {
    expect(countsAsNew([ask(1, true)], 3)).toBe(false);
    expect(countsAsNew([ask(1, true), ask(2, false)], 3)).toBe(false);
    expect(countsAsNew([ask(1, true), ask(2, false), ask(3, false)], 3)).toBe(true);
  });

  it("the three are counted from the last counted ask, whatever order the rows arrive in", () => {
    const rows = [ask(4, true), ask(1, true), ask(3, false), ask(2, false), ask(5, false)];
    expect(countsAsNew(rows, 3)).toBe(false);
    expect(countsAsNew([...rows, ask(6, false)], 3)).toBe(true);
  });
});

describe("the limits on a new product (spec A10, decisions Q32)", () => {
  const settings = { shopDailyProducts: 50, shopMonthlyProducts: 150 };

  it("a new product at the daily count is refused for the day, at the monthly for the month", () => {
    expect(refusalForCounts({ today: 50, thisMonth: 60 }, settings)).toBe(ASSIST_REFUSAL.SHOP_DAY);
    expect(refusalForCounts({ today: 3, thisMonth: 150 }, settings)).toBe(ASSIST_REFUSAL.SHOP_MONTH);
    expect(refusalForCounts({ today: 49, thisMonth: 149 }, settings)).toBeNull();
  });

  it("with both reached the month is named, because midnight would not lift it", () => {
    expect(refusalForCounts({ today: 50, thisMonth: 150 }, settings)).toBe(ASSIST_REFUSAL.SHOP_MONTH);
  });
});

describe("the usage line reads the closer limit (spec R10, decisions Q23)", () => {
  const settings = { shopDailyProducts: 50, shopMonthlyProducts: 150 };

  it("shows the count only at five or fewer left", () => {
    expect(usageLeft({ today: 44, thisMonth: 44 }, settings)).toMatchObject({ left: 6, showCount: false });
    expect(usageLeft({ today: 45, thisMonth: 45 }, settings)).toMatchObject({ left: 5, showCount: true, limitedBy: "day" });
  });

  it("names the monthly limit when it is the closer", () => {
    expect(usageLeft({ today: 3, thisMonth: 147 }, settings)).toMatchObject({ dayLeft: 47, monthLeft: 3, left: 3, limitedBy: "month", showCount: true });
  });

  it("never goes below zero", () => {
    expect(usageLeft({ today: 80, thisMonth: 200 }, settings)).toMatchObject({ dayLeft: 0, monthLeft: 0, left: 0 });
  });
});

describe("the words of a refusal (ux.md copy deck)", () => {
  const until = new Date("2027-01-31T18:30:00Z");
  const ctx = { dailyProducts: 50, until };

  it("the day limit names midnight and the month limits name the first of next month (spec A10, A11)", () => {
    expect(assistRefusalMessage(ASSIST_REFUSAL.SHOP_DAY, ctx)).toBe("You've used today's 50. More from midnight.");
    expect(assistRefusalMessage(ASSIST_REFUSAL.SHOP_MONTH, ctx)).toBe("You've used this month's suggestions. More from 1 February.");
    expect(assistRefusalMessage(ASSIST_REFUSAL.SHOP_MONEY, ctx)).toBe("You've used this month's suggestions. More from 1 February.");
    expect(assistRefusalMessage(ASSIST_REFUSAL.LISTING_MONTH, ctx)).toBe("Write it for me is paused until 1 February.");
    expect(assistRefusalMessage(ASSIST_REFUSAL.CEILING, ctx)).toBe("Write it for me is paused until 1 February.");
  });

  it("switched off, by the shop's switch or the platform's, is not available (spec A11)", () => {
    expect(assistRefusalMessage(ASSIST_REFUSAL.FEATURE_OFF, ctx)).toBe("Write it for me isn't available right now.");
    expect(assistRefusalMessage(ASSIST_REFUSAL.PLATFORM_OFF, ctx)).toBe("Write it for me isn't available right now.");
  });
});
