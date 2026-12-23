/**
 * "Where it will sell" (sale-preview D1): the rules that need no database. What drops a channel at Put on sale is a hard
 * reason and never missing facts (ADR-0053), and a feed is told what the feed itself does.
 */
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { CHANNEL } from "@server/shared/channels";
import { LISTING_PROBLEM } from "@server/listing/channel-readiness";
import { feedGap, isFetchableRef } from "@server/listing/shopfront-feed";
import { FEED_GAP } from "@server/listing/shopfront-feed.types";
import { hardReasonOf, needsOf, type PlaceFacts } from "@server/channels/sell-places";
import { HARD_REASONS, NEEDS_SHOWN, SELL_STATE } from "@server/channels/sell-places.types";
import { addSellPlacesSchema, sellPlacesPreviewSchema } from "@/lib/validation/schemas/sell-places.schema";

const open: PlaceFacts = { plan: true, connected: true, canCreate: true, inFamily: false, category: "ABAYA" };

describe("a marketplace's hard reason (D1, D2; Q3, Q7, Q13)", () => {
  it("is none for a connected marketplace that can create, outside a family, with a category (spec A3)", () => {
    expect(hardReasonOf(open)).toBeNull();
  });

  it("is each reason in turn, the plan first (Q3) and a lapsed connection before what the marketplace itself can do", () => {
    expect(hardReasonOf({ ...open, canCreate: false })).toBe(SELL_STATE.MADE_IN_HUB);
    expect(hardReasonOf({ ...open, inFamily: true })).toBe(SELL_STATE.FAMILY);
    expect(hardReasonOf({ ...open, category: null })).toBe(SELL_STATE.NO_CATEGORY);
    expect(hardReasonOf({ ...open, connected: false })).toBe(SELL_STATE.RECONNECT);
    expect(hardReasonOf({ ...open, plan: false })).toBe(SELL_STATE.LOCKED);
    expect(hardReasonOf({ plan: false, connected: false, canCreate: false, inFamily: true, category: null })).toBe(SELL_STATE.LOCKED);
    expect(hardReasonOf({ ...open, connected: false, canCreate: false })).toBe(SELL_STATE.RECONNECT);
  });

  it("never names the states that advise: needing facts or being unread is not a reason to drop a channel (ADR-0053)", () => {
    expect(HARD_REASONS).not.toContain(SELL_STATE.NEEDS);
    expect(HARD_REASONS).not.toContain(SELL_STATE.UNREAD);
    expect(HARD_REASONS).not.toContain(SELL_STATE.READY);
    expect([...HARD_REASONS].sort()).toEqual(
      [SELL_STATE.FAMILY, SELL_STATE.LOCKED, SELL_STATE.MADE_IN_HUB, SELL_STATE.NO_CATEGORY, SELL_STATE.RECONNECT].sort(),
    );
  });
});

describe("what a marketplace still needs (A3; ux.md P3 Long content)", () => {
  const fact = (label: string) => ({ kind: LISTING_PROBLEM.MISSING_FACT, fact: "colour", label }) as never;

  it("names each fact once, in readiness's words", () => {
    expect(needsOf([fact("Barcode"), fact("Barcode"), fact("Brand")])).toEqual({ needs: ["Barcode", "Brand"], more: 0 });
  });

  it("shows the first five and counts the rest", () => {
    const six = ["a", "b", "c", "d", "e", "f", "g"].map(fact);
    const { needs, more } = needsOf(six);
    expect(needs).toHaveLength(NEEDS_SHOWN);
    expect(more).toBe(2);
  });

  it("says nothing of a missing category: that is a hard reason, not a thing to answer", () => {
    expect(needsOf([{ kind: LISTING_PROBLEM.NO_CATEGORY }])).toEqual({ needs: [], more: 0 });
  });
});

describe("why a feed leaves a product out (A4; shopfront-feeds D8)", () => {
  const ok = { sold: true, category: "1604", photos: 1, description: "Nida, full length." };

  it("is none when the channel would carry it", () => {
    expect(feedGap(CHANNEL.GOOGLE, ok)).toBeNull();
    expect(feedGap(CHANNEL.GOOGLE, { ...ok, category: null })).toBeNull();
  });

  it("names a kind the channel's map does not sell, no photograph and no description", () => {
    expect(feedGap(CHANNEL.GOOGLE, { ...ok, sold: false })).toBe(FEED_GAP.NOT_SOLD);
    expect(feedGap(CHANNEL.GOOGLE, { ...ok, photos: 0 })).toBe(FEED_GAP.NO_PHOTO);
    expect(feedGap(CHANNEL.GOOGLE, { ...ok, description: "   " })).toBe(FEED_GAP.NO_DESCRIPTION);
  });

  it("asks Meta for a category where Google infers one", () => {
    expect(feedGap(CHANNEL.META, { ...ok, category: null })).toBe(FEED_GAP.NO_CATEGORY);
    expect(feedGap(CHANNEL.META, ok)).toBeNull();
  });

  it("counts only a photograph the feed can fetch", () => {
    expect(isFetchableRef("/uploads/a.webp")).toBe(true);
    expect(isFetchableRef("https://media.example/a.webp")).toBe(true);
    expect(isFetchableRef("blob:abc")).toBe(false);
    expect(isFetchableRef("data:image/png;base64,AAAA")).toBe(false);
  });
});

describe("the preview's request schema (Invariant 4; Q12)", () => {
  it("takes the answers a save would take and a photograph list", () => {
    const body = sellPlacesPreviewSchema.parse({ categoryId: "c1", kind: "abaya", facts: { colour: "black" }, description: "Soft", photos: ["/a.webp"] });
    expect(body).toMatchObject({ categoryId: "c1", kind: "abaya", facts: { colour: "black" }, photos: ["/a.webp"] });
  });

  it("refuses a field it does not name: a price, an org or a channel list is never read from here", () => {
    expect(() => sellPlacesPreviewSchema.parse({ categoryId: "c1", price: 10 })).toThrow(ZodError);
    expect(() => sellPlacesPreviewSchema.parse({ categoryId: "c1", orgId: "other" })).toThrow(ZodError);
    expect(() => sellPlacesPreviewSchema.parse({ categoryId: "c1", channels: ["amazon"] })).toThrow(ZodError);
  });
});

describe("adding a marketplace later: its request schema (Invariant 4; spec A8, D4)", () => {
  it("takes known marketplaces only, at least one, and nothing else", () => {
    expect(addSellPlacesSchema.parse({ channels: ["amazon"] })).toEqual({ channels: ["amazon"] });
    expect(() => addSellPlacesSchema.parse({ channels: [] })).toThrow(ZodError);
    expect(() => addSellPlacesSchema.parse({ channels: ["ebay"] })).toThrow(ZodError);
    expect(() => addSellPlacesSchema.parse({ channels: ["amazon"], orgId: "other" })).toThrow(ZodError);
    expect(() => addSellPlacesSchema.parse({})).toThrow(ZodError);
  });
});
