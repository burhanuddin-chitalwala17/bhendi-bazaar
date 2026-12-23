/**
 * The pieces of the AI spend limits that need no database (ai-listing-assist trd D9, D10): the
 * IST day and month at the edges, and the settings modules' bounds and model ids.
 */
import { describe, expect, it } from "vitest";
import { istDayWindow, istMonthName, istMonthWindow } from "@server/shared/ist-windows";
import { aiSettings } from "@server/content/ai-settings";
import { assistSettings } from "@server/listing/assist-settings";
import { WRITING_MODELS } from "@server/content/writing/registry";

describe("IST windows (trd D9)", () => {
  it("puts 23:59 IST in today and 00:00 IST in tomorrow", () => {
    // 2026-12-16 23:59 IST is 18:29 UTC; 2026-12-17 00:00 IST is 18:30 UTC.
    const lateTonight = istDayWindow(new Date("2026-12-16T18:29:00Z"));
    expect(lateTonight.start.toISOString()).toBe("2026-12-15T18:30:00.000Z");
    expect(lateTonight.end.toISOString()).toBe("2026-12-16T18:30:00.000Z");
    const midnight = istDayWindow(new Date("2026-12-16T18:30:00Z"));
    expect(midnight.start.toISOString()).toBe("2026-12-16T18:30:00.000Z");
  });

  it("turns the month at Indian midnight on the 1st, not UTC's", () => {
    // 2026-12-31 23:59 IST is still December; 00:00 IST on 1 January is 18:30 UTC on the 31st.
    const december = istMonthWindow(new Date("2026-12-31T18:29:00Z"));
    expect(december.start.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(december.end.toISOString()).toBe("2026-12-31T18:30:00.000Z");
    const january = istMonthWindow(new Date("2026-12-31T18:30:00Z"));
    expect(january.start.toISOString()).toBe("2026-12-31T18:30:00.000Z");
    expect(istMonthName(december.end)).toBe("January");
  });
});

describe("AI settings (trd D10; programme Q46)", () => {
  it("falls back to the coded defaults with nothing set", () => {
    expect(aiSettings({})).toEqual({
      aiListingEnabled: true,
      writingModels: { listing_suggest: ["gemini-3.8-flash"], bulk_group: ["gemini-3.8-flash"], bulk_suggest: ["gemini-3.8-flash"], answer_read: ["gemini-3.8-flash"], voice_transcribe: ["gemini-3.8-flash"], chat_read: ["gemini-3.8-flash"], video_read: ["gemini-3.8-flash"] },
      listingMonthlyPaise: 500_000,
      imageMonthlyPaise: 500_000,
      ceilingPaise: 1_000_000,
      shopMonthlyPaise: 75_000,
    });
    expect(assistSettings({})).toEqual({ shopDailyProducts: 50, shopMonthlyProducts: 150, asksPerProduct: 3, notesMaxChars: 2_000 });
  });

  it("reads a set variable and turns the platform off", () => {
    const read = aiSettings({ AI_LISTING_ENABLED: "off", AI_CEILING_PAISE: "2000000", SHOP_MONTHLY_PAISE: "0" });
    expect(read).toMatchObject({ aiListingEnabled: false, ceilingPaise: 2_000_000, shopMonthlyPaise: 0 });
    expect(assistSettings({ SHOP_DAILY_PRODUCTS: "20" }).shopDailyProducts).toBe(20);
    expect(aiSettings({ AI_LISTING_ENABLED: "False" }).aiListingEnabled).toBe(false);
  });

  it("refuses values out of bounds, naming each variable", () => {
    expect(() => aiSettings({ AI_CEILING_PAISE: "-1" })).toThrow(/AI_CEILING_PAISE/);
    expect(() => aiSettings({ LISTING_MONTHLY_PAISE: "5000.5" })).toThrow(/LISTING_MONTHLY_PAISE/);
    expect(() => aiSettings({ IMAGE_MONTHLY_PAISE: "lots" })).toThrow(/IMAGE_MONTHLY_PAISE/);
    expect(() => aiSettings({ AI_LISTING_ENABLED: "maybe" })).toThrow(/AI_LISTING_ENABLED/);
    expect(() => assistSettings({ ASKS_PER_PRODUCT: "0" })).toThrow(/ASKS_PER_PRODUCT/);
    expect(() => assistSettings({ NOTES_MAX_CHARS: "1000000" })).toThrow(/NOTES_MAX_CHARS/);
  });

  it("accepts any model id in the registry as a purpose's model, in order, and refuses one it does not hold", () => {
    for (const model of WRITING_MODELS) {
      expect(aiSettings({ WRITING_MODEL_LISTING_SUGGEST: model.id }).writingModels.listing_suggest).toEqual([model.id]);
    }
    expect(aiSettings({ WRITING_MODEL_LISTING_SUGGEST: "gemini-3.5-flash-lite, gemini-3.8-flash" }).writingModels.listing_suggest).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
    ]);
    expect(() => aiSettings({ WRITING_MODEL_LISTING_SUGGEST: "gpt-9" })).toThrow(/WRITING_MODEL_LISTING_SUGGEST/);
    expect(() => aiSettings({ WRITING_MODEL_LISTING_SUGGEST: "gemini-3.8-flash,gemini-3.8-flash" })).toThrow(/WRITING_MODEL_LISTING_SUGGEST/);
  });
});
