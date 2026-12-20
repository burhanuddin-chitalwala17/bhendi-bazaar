/**
 * Put on sale's own body (sale-preview D2): the marketplaces ticked are a subset of the closed set, and a save never carries them.
 */
import { describe, expect, it } from "vitest";

import { productDraftSaveSchema } from "@/lib/validation/schemas/product-draft.schema";
import { putOnSaleSchema, teamPutOnSaleSchema } from "@/lib/validation/schemas/put-on-sale.schema";
import { MARKETPLACE_CHANNELS } from "@server/channels/channel-connection.types";
import { startListingsPayload, startListingsSpec } from "@server/shared/jobs/start-listings.job";

describe("put on sale's body (sale-preview D2)", () => {
  it("no channels is the shop's own store only: the list defaults to empty (spec A5)", () => {
    expect(putOnSaleSchema.parse({ seenVersion: 2 })).toEqual({ seenVersion: 2, channels: [] });
    expect(putOnSaleSchema.parse({ seenVersion: 2, channels: [] }).channels).toEqual([]);
  });

  it("takes a marketplace from the closed set and refuses a name outside it (spec A5)", () => {
    for (const channel of MARKETPLACE_CHANNELS) expect(putOnSaleSchema.safeParse({ seenVersion: 0, channels: [channel] }).success).toBe(true);
    for (const bad of ["meesho", "store", "google", "ebay", ""]) expect(putOnSaleSchema.safeParse({ seenVersion: 0, channels: [bad] }).success).toBe(false);
    expect(putOnSaleSchema.safeParse({ seenVersion: 0, channels: "amazon" }).success).toBe(false);
  });

  it("stays strict and keeps the sale price's own rules", () => {
    expect(putOnSaleSchema.safeParse({ seenVersion: 0, channels: ["amazon"], slug: "x" }).success).toBe(false);
    expect(putOnSaleSchema.safeParse({ seenVersion: -1 }).success).toBe(false);
    expect(putOnSaleSchema.safeParse({ seenVersion: 1, salePrice: 499 }).success).toBe(true);
  });

  it("the team's twin takes the same channels and still needs its reason", () => {
    expect(teamPutOnSaleSchema.safeParse({ seenVersion: 0, channels: ["amazon"], reason: "Asked on the phone" }).success).toBe(true);
    expect(teamPutOnSaleSchema.safeParse({ seenVersion: 0, channels: ["amazon"] }).success).toBe(false);
    expect(teamPutOnSaleSchema.safeParse({ seenVersion: 0, channels: ["ebay"], reason: "Asked on the phone" }).success).toBe(false);
  });

  it("an autosave never carries channels: only Put on sale does", () => {
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, channels: ["amazon"] }).success).toBe(false);
  });
});

describe("the start-listings job's payload (sale-preview D3)", () => {
  it("names a shop, a product and at least one channel", () => {
    expect(startListingsPayload.safeParse({ orgId: "o", productId: "p", channels: ["amazon"] }).success).toBe(true);
    expect(startListingsPayload.safeParse({ orgId: "o", productId: "p", channels: [] }).success).toBe(false);
    expect(startListingsPayload.safeParse({ orgId: "o", channels: ["amazon"] }).success).toBe(false);
  });

  it("counts against the shop's own fairness group and retries a transient fault", () => {
    expect(startListingsSpec.group?.({ orgId: "o1", productId: "p", channels: ["amazon"] })).toBe("o1");
    expect(startListingsSpec.retry?.limit).toBeGreaterThan(0);
  });
});
