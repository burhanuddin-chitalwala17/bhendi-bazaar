/** The campaign editor's product search (whatsapp-campaigns Q24): a parsed query, and picked products never hidden by it. */
import { describe, expect, it } from "vitest";

import { productRows } from "@/components/campaigns/campaign-view";
import { campaignProductSearchSchema } from "@/lib/validation/schemas/campaign.schema";

const p = (id: string, onWhatsApp = true) => ({ id, name: id.toUpperCase(), onWhatsApp });

describe("campaign product search", () => {
  it("parses a term and a page, never trusting either (Invariant 4)", () => {
    expect(campaignProductSearchSchema.parse({ q: "  kurta " })).toEqual({ q: "kurta", page: 1 });
    expect(campaignProductSearchSchema.parse({ q: "kurta", page: "3" })).toEqual({ q: "kurta", page: 3 });
    expect(campaignProductSearchSchema.safeParse({ q: "" }).success).toBe(false);
    expect(campaignProductSearchSchema.safeParse({ q: "   " }).success).toBe(false);
    expect(campaignProductSearchSchema.safeParse({ q: "x".repeat(61) }).success).toBe(false);
    expect(campaignProductSearchSchema.safeParse({ q: "kurta", page: "0" }).success).toBe(false);
    expect(campaignProductSearchSchema.safeParse({ q: "kurta", page: "1.5" }).success).toBe(false);
    expect(campaignProductSearchSchema.safeParse({ q: "kurta", page: "1000" }).success).toBe(false);
    expect(campaignProductSearchSchema.safeParse({ q: "kurta", orgId: "another" }).success).toBe(false);
  });

  it("without a search, lists what the page offered, after any picked from an earlier search", () => {
    const known = new Map([p("a"), p("b"), p("s")].map((x) => [x.id, x]));
    expect(productRows(["s", "a"], known, [p("a"), p("b")], null).map((r) => r.id)).toEqual(["s", "a", "b"]);
  });

  it("while searching, keeps every picked product shown first, then the matches not already picked", () => {
    const known = new Map([p("a"), p("gone", false), p("m1")].map((x) => [x.id, x]));
    const rows = productRows(["gone", "a"], known, [p("a"), p("b")], [p("m1"), p("a")]);
    expect(rows.map((r) => r.id)).toEqual(["gone", "a", "m1"]);
    expect(rows[0].onWhatsApp).toBe(false);
  });

  it("leaves out a picked product it cannot name, which the editor offers to remove", () => {
    expect(productRows(["deleted"], new Map(), [], [p("m1")]).map((r) => r.id)).toEqual(["m1"]);
  });
});
