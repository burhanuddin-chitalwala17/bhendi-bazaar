/**
 * Adding a marketplace to a product on sale (sale-preview D4, spec A8): both routes parse, hand the service the shop's
 * own id, and the team's route records who acted. The service is stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  add: vi.fn(),
  record: vi.fn(async () => undefined),
  shopOf: vi.fn(async () => "org_9"),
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
vi.mock("@/lib/admin-auth", () => ({ requirePlatformAdmin: async () => undefined, requirePlatformAdminId: async () => "admin_1" }));
vi.mock("@server/channels/sell-places.service", () => ({ sellPlacesService: { add: h.add, forProduct: vi.fn() } }));
vi.mock("@server/catalog/product-team.service", () => ({ productTeamService: { shopOf: h.shopOf } }));
vi.mock("@server/shared/audit/audit.service", () => ({ recordAdminActions: h.record }));

import { POST as orgPost } from "@/app/api/org/[orgId]/products/[id]/sell-places/route";
import { POST as adminPost } from "@/app/api/admin/products/[id]/sell-places/route";

const call = (post: typeof orgPost | typeof adminPost, body: unknown, params: Record<string, string>) =>
  (post as (r: NextRequest, c: { params: Promise<unknown> }) => Promise<Response>)(
    new NextRequest("https://bhendi-bazaar.com/api/x", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve(params) },
  );

describe("the add-a-marketplace routes (sale-preview D4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.add.mockResolvedValue({ productId: "p1", kept: ["amazon"], dropped: [{ channel: "flipkart", reason: "made_in_hub" }] });
  });

  it("the shop's route adds for the verified shop and answers what was kept and dropped (spec A8)", async () => {
    const res = await call(orgPost, { channels: ["amazon", "flipkart"] }, { orgId: "org_1", id: "p1" });
    expect(h.add).toHaveBeenCalledWith("org_1", "p1", ["amazon", "flipkart"]);
    expect(await res.json()).toEqual({ productId: "p1", kept: ["amazon"], dropped: [{ channel: "flipkart", reason: "made_in_hub" }] });
  });

  it("an unknown marketplace, an empty list or an org in the body is a 400 that adds nothing (Invariant 4)", async () => {
    for (const body of [{ channels: ["ebay"] }, { channels: [] }, { channels: ["amazon"], orgId: "org_2" }]) {
      expect((await call(orgPost, body, { orgId: "org_1", id: "p1" })).status).toBe(400);
      expect((await call(adminPost, { ...body, reason: "Shop asked us" }, { id: "p1" })).status).toBe(400);
    }
    expect(h.add).not.toHaveBeenCalled();
  });

  it("the team's route adds for the product's own shop and records one entry per marketplace started (spec A8)", async () => {
    const res = await call(adminPost, { channels: ["amazon"], reason: "Shop asked us to" }, { id: "p1" });
    expect(res.status).toBe(200);
    expect(h.add).toHaveBeenCalledWith("org_9", "p1", ["amazon"]);
    expect(h.record).toHaveBeenCalledWith([expect.objectContaining({ adminId: "admin_1", resource: "Product", resourceId: "p1", metadata: { orgId: "org_9", channel: "amazon", reason: "Shop asked us to" } })]);
  });

  it("a marketplace dropped for a hard reason records nothing (H4)", async () => {
    h.add.mockResolvedValue({ productId: "p1", kept: [], dropped: [{ channel: "amazon", reason: "locked" }] });
    await call(adminPost, { channels: ["amazon"], reason: "Shop asked us to" }, { id: "p1" });
    expect(h.record).toHaveBeenCalledWith([]);
  });

  it("the team's route refuses a missing, blank or too-short reason and adds nothing (team actions give a reason)", async () => {
    for (const reason of [undefined, "", "   ", "ab", "x".repeat(201)]) {
      const res = await call(adminPost, { channels: ["amazon"], ...(reason === undefined ? {} : { reason }) }, { id: "p1" });
      expect(res.status).toBe(400);
    }
    expect(h.add).not.toHaveBeenCalled();
    expect(h.record).not.toHaveBeenCalled();
  });

  it("the shop's route takes no reason: one in the body is a 400, as any unknown field", async () => {
    expect((await call(orgPost, { channels: ["amazon"], reason: "Shop asked us to" }, { orgId: "org_1", id: "p1" })).status).toBe(400);
  });
});
