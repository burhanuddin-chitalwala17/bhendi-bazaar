/**
 * The bulk selection's marketplaces (sale-preview D5, spec A9): the pure rules for what each product carries and B7's counts, the
 * body and query schemas, and the routes that compose channels with the batch's sale. Services are stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { bulkCount, bulkKept, stateFromReadiness } from "@server/channels/sell-places";
import { SELL_STATE, type SellState } from "@server/channels/sell-places.types";
import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import { batchPutOnSaleSchema, batchSalePreviewQuerySchema } from "@/lib/validation/schemas/listing-batch.schema";

const states = (entries: Array<[MarketplaceChannel, SellState]>) => new Map(entries);

describe("what a bulk Put on sale carries for one product (D5, A9)", () => {
  it("carries only the marketplaces that are READY for it, and says why the rest were left", () => {
    const row = bulkKept("p1", ["amazon", "flipkart"], states([["amazon", SELL_STATE.READY], ["flipkart", SELL_STATE.MADE_IN_HUB]]));
    expect(row).toEqual({ productId: "p1", kept: ["amazon"], dropped: [{ channel: "flipkart", reason: "made_in_hub" }] });
  });

  it("does not start a marketplace that still needs facts: that is the listing screen's send, as ADR-0053 leaves it", () => {
    expect(bulkKept("p1", ["amazon"], states([["amazon", SELL_STATE.NEEDS]]))).toEqual({ productId: "p1", kept: [], dropped: [{ channel: "amazon", reason: "needs" }] });
  });

  it("does not start a marketplace whose state could not be read, and a channel with no state is treated as not connected", () => {
    expect(bulkKept("p1", ["amazon"], states([["amazon", SELL_STATE.UNREAD]])).kept).toEqual([]);
    expect(bulkKept("p1", ["amazon"], new Map()).dropped).toEqual([{ channel: "amazon", reason: "reconnect" }]);
  });
});

describe("a marketplace state once no hard reason holds (D5)", () => {
  it("is unread when readiness could not be read, whatever it would have asked, else needs or ready", () => {
    expect(stateFromReadiness(false, false)).toBe("unread");
    expect(stateFromReadiness(false, true)).toBe("unread");
    expect(stateFromReadiness(true, true)).toBe("needs");
    expect(stateFromReadiness(true, false)).toBe("ready");
  });
});

describe("B7's count per marketplace (D5, A9)", () => {
  it("counts ready, needing facts and unavailable apart", () => {
    const counts = bulkCount("amazon", "Amazon", ["ready", "ready", "needs", "unread", "family", "no_category"]);
    expect(counts).toEqual({ channel: "amazon", label: "Amazon", ready: 2, needs: 2, unavailable: 2, locked: false });
  });

  it("is locked, never hidden, when every product is held back by the plan (Q3)", () => {
    expect(bulkCount("amazon", "Amazon", ["locked", "locked"])).toMatchObject({ locked: true, ready: 0, unavailable: 0 });
    expect(bulkCount("amazon", "Amazon", ["locked", "ready"]).locked).toBe(false);
  });
});

describe("the put-on-sale body and preview query (D5; Invariant 4)", () => {
  const products = [{ productId: "p1", seenVersion: 2 }];
  it("defaults channels to none and refuses an unknown marketplace or an org in the body", () => {
    expect(batchPutOnSaleSchema.parse({ products }).channels).toEqual([]);
    expect(batchPutOnSaleSchema.parse({ products, channels: ["amazon"] }).channels).toEqual(["amazon"]);
    expect(() => batchPutOnSaleSchema.parse({ products, channels: ["ebay"] })).toThrow(/Invalid option/i);
    expect(() => batchPutOnSaleSchema.parse({ products, orgId: "o2" })).toThrow(/unrecognized/i);
  });

  it("reads ids as a comma-separated list of one to twenty, each once", () => {
    expect(batchSalePreviewQuerySchema.parse({ ids: "a, b" }).ids).toEqual(["a", "b"]);
    expect(() => batchSalePreviewQuerySchema.parse({ ids: "" })).toThrow(/Too small|at least/i);
    expect(() => batchSalePreviewQuerySchema.parse({ ids: "a,a" })).toThrow(/once/);
    expect(() => batchSalePreviewQuerySchema.parse({ ids: Array.from({ length: 21 }, (_, i) => `p${i}`).join(",") })).toThrow(/up to 20/);
    expect(() => batchSalePreviewQuerySchema.parse({})).toThrow(/ids/);
  });
});

const h = vi.hoisted(() => ({
  keepReady: vi.fn(),
  bulkPreview: vi.fn(),
  putOnSale: vi.fn(),
  assertSelection: vi.fn(async () => undefined),
}));

vi.mock("@/lib/org-auth", async () => {
  const { toErrorResponse } = await import("@/lib/api-error-response");
  return {
    withOrg: (handler: (r: NextRequest, s: unknown, p: unknown) => Promise<Response>) => async (request: NextRequest, context: { params: Promise<unknown> }) => {
      try {
        return await handler(request, { orgId: "org_1", userId: "u_1" }, await context.params);
      } catch (error) {
        return toErrorResponse(error, "Something went wrong.");
      }
    },
  };
});
vi.mock("@server/channels/sell-places.service", () => ({ sellPlacesService: { keepReady: h.keepReady, bulkPreview: h.bulkPreview } }));
vi.mock("@server/listing/bulk/sale.service", () => ({ saleService: { putOnSale: h.putOnSale, assertSelection: h.assertSelection } }));

import { POST as salePost } from "@/app/api/org/[orgId]/listing-batches/[id]/put-on-sale/route";
import { GET as previewGet } from "@/app/api/org/[orgId]/listing-batches/[id]/put-on-sale/preview/route";

const params = { orgId: "org_1", id: "b1" };
const post = (body: unknown) =>
  (salePost as (r: NextRequest, c: { params: Promise<unknown> }) => Promise<Response>)(new NextRequest("https://bhendi-bazaar.com/api/x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve(params) });
const get = (query: string) =>
  (previewGet as (r: NextRequest, c: { params: Promise<unknown> }) => Promise<Response>)(new NextRequest(`https://bhendi-bazaar.com/api/x?${query}`), { params: Promise.resolve(params) });
const products = [{ productId: "p1", seenVersion: 2 }, { productId: "p2", seenVersion: 1 }];

describe("the bulk put-on-sale route composes channels and the batch (D5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.putOnSale.mockResolvedValue({ onSale: 2, missing: 0, failed: 0, products: [], finished: true, state: "FINISHED", version: 4 });
  });

  it("with no channels asks nothing of channels and hands the batch an empty map (spec A9)", async () => {
    await post({ products });
    expect(h.keepReady).not.toHaveBeenCalled();
    expect(h.putOnSale).toHaveBeenCalledWith("org_1", "u_1", "b1", products, undefined, new Map());
  });

  it("keeps the ready channels per product first and hands the batch each product's own list", async () => {
    h.keepReady.mockResolvedValue([
      { productId: "p1", kept: ["amazon"], dropped: [] },
      { productId: "p2", kept: [], dropped: [{ channel: "amazon", reason: "needs" }] },
    ]);
    await post({ products, channels: ["amazon"] });
    expect(h.keepReady).toHaveBeenCalledWith("org_1", ["p1", "p2"], ["amazon"]);
    const kept = h.putOnSale.mock.calls[0][5] as Map<string, { kept: string[] }>;
    expect([...kept.entries()].map(([id, v]) => [id, v.kept])).toEqual([["p1", ["amazon"]], ["p2", []]]);
  });

  it("a marketplace read that fails never stops the sale: it goes ahead with nothing started and says so (hld D2)", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.keepReady.mockRejectedValue(new Error("db down"));
    const res = await post({ products, channels: ["amazon"] });
    quiet.mockRestore();
    expect(res.status).toBe(200);
    expect(h.putOnSale.mock.calls[0][5]).toEqual(new Map());
    expect(await res.json()).toMatchObject({ onSale: 2, channelsFailed: true });
  });

  it("an unknown marketplace is a 400 that sells and keeps nothing", async () => {
    expect((await post({ products, channels: ["ebay"] })).status).toBe(400);
    expect(h.putOnSale).not.toHaveBeenCalled();
    expect(h.keepReady).not.toHaveBeenCalled();
  });
});

describe("the bulk preview route (D5, spec A9)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("checks the ids are this batch's, then answers B7's counts, uncached", async () => {
    h.bulkPreview.mockResolvedValue({ products: 2, marketplaces: [{ channel: "amazon", label: "Amazon", ready: 2, needs: 0, unavailable: 0, locked: false }] });
    const res = await get("ids=p1,p2");
    expect(h.assertSelection).toHaveBeenCalledWith("org_1", "b1", ["p1", "p2"]);
    expect(h.bulkPreview).toHaveBeenCalledWith("org_1", ["p1", "p2"]);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await res.json()).marketplaces[0]).toMatchObject({ channel: "amazon", ready: 2 });
  });

  it("refuses a missing or empty ids with a 400 and reads nothing", async () => {
    expect((await get("")).status).toBe(400);
    expect((await get("ids=")).status).toBe(400);
    expect(h.bulkPreview).not.toHaveBeenCalled();
  });
});
