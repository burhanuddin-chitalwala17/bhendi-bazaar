import { describe, expect, it } from "vitest";

import { pageSuggestion, planBulk, sendRefusal } from "@server/channels/bulk-plan";

const item = (productId: string, extra: Partial<{ action: string; ticked: boolean; pageChosen: boolean; outcome: string }> = {}) => ({
  productId, action: "create", ticked: true, pageChosen: true, outcome: "waiting", ...extra,
});

describe("a new listing's page suggestion (bulk-publish D2, Q2)", () => {
  it("offers the page a barcode found, and a new page otherwise (spec A3)", () => {
    expect(pageSuggestion({ familyId: null }, [{ externalId: "B01", title: "Silk hijab", matchedBy: "barcode" }]))
      .toEqual({ mode: "offer", targetExternalId: "B01", pageTitle: "Silk hijab" });
    expect(pageSuggestion({ familyId: null }, [])).toEqual({ mode: "new", targetExternalId: null, pageTitle: null });
  });

  it("never offers a page matched by name alone: a guess is not a match", () => {
    expect(pageSuggestion({ familyId: null }, [{ externalId: "B02", title: "Hijab", matchedBy: "name" }]).mode).toBe("new");
  });

  it("sends a family's member as its family, on a new page (marketplace-publish Q11)", () => {
    expect(pageSuggestion({ familyId: "fam" }, [{ externalId: "B01", title: "Silk hijab", matchedBy: "barcode" }]).mode).toBe("new");
  });
});

describe("why Send sends nothing (bulk-publish R4, R6; ux.md Refused, Stale)", () => {
  it("asks for a tick when nothing is ticked", () => {
    expect(sendRefusal([item("a", { ticked: false })], new Set(), 0)).toBe("nothing_ticked");
  });

  it("says nothing new when every ticked new listing is already there (spec A4)", () => {
    expect(sendRefusal([item("a"), item("b")], new Set(["a", "b"]), 0)).toBe("nothing_new");
    expect(sendRefusal([item("a", { outcome: "queued" })], new Set(), 0)).toBe("nothing_new");
    // A change to a product that is there is still something to send.
    expect(sendRefusal([item("a"), item("b", { action: "update" })], new Set(["a", "b"]), 0)).toBeNull();
  });

  it("refuses a new listing whose page is not chosen yet", () => {
    expect(sendRefusal([item("a", { pageChosen: false })], new Set(), 0)).toBe("pages_not_chosen");
    expect(sendRefusal([item("a", { pageChosen: false, ticked: false }), item("b")], new Set(), 0)).toBeNull();
  });

  it("refuses when products were saved since the review", () => {
    expect(sendRefusal([item("a")], new Set(), 1)).toBe("stale");
  });
});

describe("the ready products a run starts from (bulk-publish D3)", () => {
  it("lists only ready products, never one there, archived or needing a fix", () => {
    const plan = planBulk([
      { id: "r", archived: false, there: false, problems: [] },
      { id: "t", archived: false, there: true, problems: [] },
      { id: "x", archived: true, there: false, problems: [] },
      { id: "f", archived: false, there: false, problems: [{ fix: "no_photo" }] },
    ]);
    expect(plan.readyIds).toEqual(["r"]);
  });
});
