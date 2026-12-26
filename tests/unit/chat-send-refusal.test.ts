/**
 * The chat's marketplaces (sale-preview D6, spec A9): "Save and send to {marketplace}" starts the one marketplace after the set saved, and a
 * refusal's issues map to the facts that answer them through the channel map, or to none (the listing screen). Services are stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { refusalIssues } from "@server/channels/listing-refusal";
import type { ListingComplaint } from "@server/channels/listing-complaints";
import { chatSetSchema } from "@/lib/validation/schemas/chat.schema";

const complaint = (issues: Array<Partial<ListingComplaint["issues"][number]>>, theirCategory: string | null = "ABAYA"): ListingComplaint => ({
  orgId: "o", productId: "p", channel: "amazon", productType: null, kind: null, theirCategory,
  issues: issues.map((i) => ({ code: "x", attribute: null, message: "No.", field: null, need: null, ...i })),
});
const rows = [
  { theirCategory: "ABAYA", theirAttribute: "color", fact: "colour" },
  { theirCategory: "ABAYA", theirAttribute: "material.value", fact: "material" },
  { theirCategory: "OTHER", theirAttribute: "pattern", fact: "pattern" },
];

describe("mapping a refusal's issues to facts (D6)", () => {
  it("maps a named attribute to its fact through the type the listing was made under", () => {
    expect(refusalIssues(complaint([{ attribute: "color", message: "Colour is needed." }]), rows)).toEqual([{ message: "Colour is needed.", fact: "colour" }]);
  });

  it("matches a nested attribute by its first part, and never takes a fact from another type", () => {
    expect(refusalIssues(complaint([{ attribute: "material" }]), rows)[0].fact).toBe("material");
    expect(refusalIssues(complaint([{ attribute: "pattern" }]), rows)[0].fact).toBeNull();
  });

  it("gives an issue with no attribute, a brand or MRP need, or a listing field no fact, so the listing screen opens", () => {
    const issues = refusalIssues(complaint([{ attribute: null }, { attribute: "color", need: "brand" }, { attribute: "color", field: "title" }]), rows);
    expect(issues.map((i) => i.fact)).toEqual([null, null, null]);
  });

  it("with no category known searches every row of the type", () => {
    expect(refusalIssues(complaint([{ attribute: "pattern" }], null), rows)[0].fact).toBe("pattern");
  });
});

describe("a set may name a marketplace to send to (D6; Invariant 4)", () => {
  const answers = { setId: "set-12345678", setKind: "ANSWERS", seenVersion: 3, answers: { colour: "black" } };
  it("accepts sendTo on an answers set only, and refuses an unknown marketplace", () => {
    expect(chatSetSchema.parse({ ...answers, sendTo: "amazon" }).sendTo).toBe("amazon");
    expect(() => chatSetSchema.parse({ ...answers, sendTo: "ebay" })).toThrow(/Invalid option/i);
    expect(() => chatSetSchema.parse({ setId: "set-12345678", setKind: "NUMBERS", seenVersion: 1, numbers: { price: 10 }, sendTo: "amazon" })).toThrow(/carries what its kind/);
  });
});

const h = vi.hoisted(() => ({ save: vi.fn(), sendAfterSave: vi.fn(), refusal: vi.fn(), shopOf: vi.fn(async () => "org_9"), record: vi.fn(async () => undefined) }));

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
vi.mock("@server/listing/chat/chat-set.service", () => ({ chatSetService: { save: h.save } }));
vi.mock("@server/channels/sell-places.service", () => ({ sellPlacesService: { sendAfterSave: h.sendAfterSave, refusal: h.refusal } }));
vi.mock("@server/catalog/product-team.service", () => ({ productTeamService: { shopOf: h.shopOf } }));
vi.mock("@server/shared/audit/audit.service", () => ({ recordAdminActions: h.record }));

import { POST as orgSets } from "@/app/api/org/[orgId]/products/[id]/chat/sets/route";
import { POST as adminSets } from "@/app/api/admin/products/[id]/chat/sets/route";
import { GET as orgRefusal } from "@/app/api/org/[orgId]/products/[id]/sell-places/refusal/route";
import { GET as adminRefusal } from "@/app/api/admin/products/[id]/sell-places/refusal/route";

type Handler = (r: NextRequest, c: { params: Promise<unknown> }) => Promise<Response>;
const call = (handler: unknown, url: string, params: Record<string, string>, body?: unknown) =>
  (handler as Handler)(new NextRequest(`https://bhendi-bazaar.com${url}`, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve(params) });
const set = { setId: "set-12345678", setKind: "ANSWERS", seenVersion: 3, answers: { colour: "black" } };
const saved = { status: "saved", version: 4, facts: ["colour"], messageId: "m1", undoAvailable: true, replayed: false };

describe("the chat's set route sends after it saves (D6, spec A9)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.save.mockResolvedValue(saved);
    h.sendAfterSave.mockResolvedValue({ sent: { productId: "p1", kept: ["amazon"], dropped: [] }, sendFailed: false });
  });

  it("without sendTo saves only, as before", async () => {
    const res = await call(orgSets, "/x", { orgId: "org_1", id: "p1" }, set);
    expect(h.sendAfterSave).not.toHaveBeenCalled();
    expect(await res.json()).toEqual(saved);
  });

  it("with sendTo saves first, never passes sendTo on to the save, then sends to that one marketplace", async () => {
    const res = await call(orgSets, "/x", { orgId: "org_1", id: "p1" }, { ...set, sendTo: "amazon" });
    expect(h.save).toHaveBeenCalledWith("org_1", "p1", set, { userId: "u_1", team: false });
    expect(h.sendAfterSave).toHaveBeenCalledWith("org_1", "p1", "amazon");
    expect(await res.json()).toMatchObject({ ...saved, sent: { kept: ["amazon"] }, sendFailed: false });
  });

  it("sends nothing when the set did not save (an unusual price asks again)", async () => {
    h.save.mockResolvedValue({ status: "unusual", field: "price", category: "Abayas" });
    const res = await call(orgSets, "/x", { orgId: "org_1", id: "p1" }, { ...set, sendTo: "amazon" });
    expect(h.sendAfterSave).not.toHaveBeenCalled();
    expect(await res.json()).toMatchObject({ status: "unusual" });
  });

  it("the team's twin sends nothing when the set did not save", async () => {
    h.save.mockResolvedValue({ status: "unusual", field: "price", category: "Abayas" });
    await call(adminSets, "/x", { id: "p1" }, { ...set, sendTo: "amazon", reason: "The shop asked us to." });
    expect(h.sendAfterSave).not.toHaveBeenCalled();
    expect(h.record).not.toHaveBeenCalled();
  });

  it("the team's twin sends to the product's own shop and records one entry per marketplace started", async () => {
    const res = await call(adminSets, "/x", { id: "p1" }, { ...set, sendTo: "amazon", reason: "The shop asked us to." });
    expect(res.status).toBe(200);
    expect(h.sendAfterSave).toHaveBeenCalledWith("org_9", "p1", "amazon");
    expect(h.record).toHaveBeenCalledWith([expect.objectContaining({ adminId: "admin_1", resourceId: "p1", metadata: { orgId: "org_9", channel: "amazon", reason: "The shop asked us to." } })]);
  });

  it("a send that kept nothing records nothing", async () => {
    h.sendAfterSave.mockResolvedValue({ sent: { productId: "p1", kept: [], dropped: [{ channel: "amazon", reason: "locked" }] }, sendFailed: false });
    await call(adminSets, "/x", { id: "p1" }, { ...set, sendTo: "amazon", reason: "The shop asked us to." });
    expect(h.record).toHaveBeenCalledWith([]);
  });
});

describe("the refusal read (D6)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("answers the mapped refusal for the verified shop, and for the team the product's own shop", async () => {
    h.refusal.mockResolvedValue({ channel: "amazon", label: "Amazon", issues: [{ message: "Colour is needed.", fact: "colour" }] });
    expect(await (await call(orgRefusal, "/x?channel=amazon", { orgId: "org_1", id: "p1" })).json()).toEqual({ refusal: { channel: "amazon", label: "Amazon", issues: [{ message: "Colour is needed.", fact: "colour" }] } });
    expect(h.refusal).toHaveBeenCalledWith("org_1", "p1", "amazon");
    await call(adminRefusal, "/x?channel=amazon", { id: "p1" });
    expect(h.refusal).toHaveBeenLastCalledWith("org_9", "p1", "amazon");
  });

  it("refuses an unknown or missing marketplace with a 400 and reads nothing", async () => {
    expect((await call(orgRefusal, "/x?channel=ebay", { orgId: "org_1", id: "p1" })).status).toBe(400);
    expect((await call(adminRefusal, "/x", { id: "p1" })).status).toBe(400);
    expect(h.refusal).not.toHaveBeenCalled();
  });
});
