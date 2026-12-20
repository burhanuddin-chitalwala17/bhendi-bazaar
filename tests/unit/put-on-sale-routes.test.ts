/**
 * The put-on-sale routes compose channels and catalog (sale-preview D2): they keep the ticked marketplaces first, hand
 * catalog only the kept list, and report each dropped with its reason. Both services are stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  keep: vi.fn(),
  putOnSale: vi.fn(),
  teamPutOnSale: vi.fn(),
  shopOf: vi.fn(async () => "org_1"),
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
vi.mock("@/lib/admin-auth", () => ({ requirePlatformAdminId: async () => "admin_1" }));
vi.mock("@server/channels/sell-places.service", () => ({ sellPlacesService: { keep: h.keep } }));
vi.mock("@server/catalog/admin.product.service", () => ({ productsService: { putOnSale: h.putOnSale } }));
vi.mock("@server/catalog/product-team.service", () => ({ productTeamService: { putOnSale: h.teamPutOnSale, shopOf: h.shopOf } }));

import { POST as orgPost } from "@/app/api/org/[orgId]/products/[id]/put-on-sale/route";
import { POST as adminPost } from "@/app/api/admin/products/[id]/put-on-sale/route";

const onSale = { status: "onSale", product: { id: "p1" } };
const call = (post: typeof orgPost | typeof adminPost, body: unknown, params: Record<string, string>) =>
  (post as (r: NextRequest, c: { params: Promise<unknown> }) => Promise<Response>)(
    new NextRequest("https://bhendi-bazaar.com/api/x", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve(params) },
  );

describe("the put-on-sale routes (sale-preview D2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.putOnSale.mockResolvedValue(onSale);
    h.teamPutOnSale.mockResolvedValue(onSale);
  });

  it("with no channels asks nothing of channels and starts nothing (spec A5)", async () => {
    const res = await call(orgPost, { seenVersion: 3 }, { orgId: "org_1", id: "p1" });
    expect(h.keep).not.toHaveBeenCalled();
    expect(h.putOnSale).toHaveBeenCalledWith("p1", "org_1", { seenVersion: 3, startListings: undefined }, { userId: "u_1", team: false });
    expect(await res.json()).toEqual(onSale);
  });

  it("keeps first, hands catalog only the kept list and reports the dropped with their reason (H4)", async () => {
    h.keep.mockResolvedValue([{ productId: "p1", kept: ["amazon"], dropped: [{ channel: "flipkart", reason: "made_in_hub" }] }]);
    const res = await call(orgPost, { seenVersion: 3, channels: ["amazon", "flipkart"] }, { orgId: "org_1", id: "p1" });
    expect(h.keep).toHaveBeenCalledWith("org_1", ["p1"], ["amazon", "flipkart"]);
    expect(h.putOnSale.mock.calls[0][2]).toEqual({ seenVersion: 3, startListings: ["amazon"] });
    expect(await res.json()).toEqual({ ...onSale, channels: { kept: ["amazon"], dropped: [{ channel: "flipkart", reason: "made_in_hub" }] } });
  });

  it("a refused sale answers 422 without channels, and an unknown channel is a 400 that touches nothing (spec A5)", async () => {
    h.putOnSale.mockResolvedValue({ status: "missing", missing: ["photo"] });
    h.keep.mockResolvedValue([{ productId: "p1", kept: ["amazon"], dropped: [] }]);
    const missing = await call(orgPost, { seenVersion: 3, channels: ["amazon"] }, { orgId: "org_1", id: "p1" });
    expect(missing.status).toBe(422);
    expect(await missing.json()).toEqual({ status: "missing", missing: ["photo"] });
    h.keep.mockClear();
    h.putOnSale.mockClear();
    const bad = await call(orgPost, { seenVersion: 3, channels: ["ebay"] }, { orgId: "org_1", id: "p1" });
    expect(bad.status).toBe(400);
    expect(h.keep).not.toHaveBeenCalled();
    expect(h.putOnSale).not.toHaveBeenCalled();
  });

  it("the team's twin with no channels asks nothing of channels either (spec A5)", async () => {
    await call(adminPost, { seenVersion: 1, reason: "Asked on the phone" }, { id: "p1" });
    expect(h.keep).not.toHaveBeenCalled();
    expect(h.teamPutOnSale).toHaveBeenCalledWith("p1", { seenVersion: 1, reason: "Asked on the phone", startListings: undefined }, "admin_1");
  });

  it("the team's twin keeps for the product's own shop and passes the reason along (spec A5, H4)", async () => {
    h.keep.mockResolvedValue([{ productId: "p1", kept: ["amazon"], dropped: [] }]);
    const res = await call(adminPost, { seenVersion: 1, channels: ["amazon"], reason: "Asked on the phone" }, { id: "p1" });
    expect(h.keep).toHaveBeenCalledWith("org_1", ["p1"], ["amazon"]);
    expect(h.teamPutOnSale).toHaveBeenCalledWith("p1", { seenVersion: 1, reason: "Asked on the phone", startListings: ["amazon"] }, "admin_1");
    expect((await res.json()).channels).toEqual({ kept: ["amazon"], dropped: [] });
  });
});
