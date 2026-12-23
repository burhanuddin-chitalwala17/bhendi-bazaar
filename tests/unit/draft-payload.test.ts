/** What the form sends a draft: only what the seller changed, empty where nothing was entered (listing-drafts D10, D15, R4). */
import { describe, expect, it } from "vitest";
import { DRAFT_FIELD_KEYS, productDraftSaveSchema } from "@/lib/validation/schemas/product-draft.schema";
import { baseline, changedFields, draftPayload, formValue, openingStep, saleItemStep } from "@/components/shared/forms/product/draft-payload";
import { SALE_ITEM } from "@server/catalog/product-draft.types";

const values = {
  name: "Abaya", description: "", price: 0, currency: "INR", orgId: "org-1", categoryId: "", tags: [], flags: [], media: [],
  weight: 0, stockLocations: [{ orgAddressId: "loc-1", quantity: 0 }], sku: "", lowStockThreshold: 10, keyFeatures: [],
  facts: {}, measurements: {}, kind: null, familyId: null, brandId: null, mrp: null, barcode: "",
} as never;

describe("the draft payload (spec A3, R4)", () => {
  it("a price or weight not entered is null, never a default (A3)", () => {
    const sent = draftPayload(values, ["price", "weight"], { stockTouched: false });
    expect(sent).toEqual({ price: null, weight: null });
    expect(draftPayload({ ...(values as object), price: Number.NaN, weight: Number.NaN } as never, ["price", "weight"], { stockTouched: false })).toEqual({ price: null, weight: null });
    expect(draftPayload({ ...(values as object), price: 899, weight: 0.3 } as never, ["price", "weight"], { stockTouched: false })).toEqual({ price: 899, weight: 0.3 });
  });

  it("stock is sent only once the seller has touched it, so an untouched zero never counts as recorded (A5, R4)", () => {
    expect(draftPayload(values, ["stockLocations"], { stockTouched: false })).toEqual({});
    expect(draftPayload(values, ["stockLocations"], { stockTouched: true })).toEqual({ stockLocations: [{ orgAddressId: "loc-1", quantity: 0 }] });
  });

  it("never names a field the server owns or the draft refuses: the org, the reason, the legacy sizes (Invariant 4)", () => {
    const sent = draftPayload({ ...(values as object), reason: "because", sizes: ["M"] } as never, ["orgId", "reason", "sizes", "name"], { stockTouched: false });
    expect(sent).toEqual({ name: "Abaya" });
  });

  it("every body it can make parses through the draft save schema, which refuses unknown keys (D10)", () => {
    const everything = draftPayload(
      { ...(values as object), price: 899, weight: 0.3, mrp: 999, description: "Soft", categoryId: "c1", sku: "K-1", barcode: "", salePrice: 799 } as never,
      DRAFT_FIELD_KEYS,
      { stockTouched: true },
    );
    expect(productDraftSaveSchema.safeParse({ ...everything, seenVersion: 0 }).success).toBe(true);
  });

  it("answers for a category the seller moved away from are not sent (D5)", () => {
    const sent = draftPayload(
      { ...(values as object), facts: { fabric: "nida", obsolete: "x" }, kind: "gone" } as never,
      ["facts", "kind"],
      { stockTouched: false, productType: { key: "abaya", facts: ["fabric"], measures: [], kinds: [] } as never },
    );
    expect(sent.facts).toEqual({ fabric: "nida" });
    expect(sent.kind).toBeNull();
  });
});

describe("what changed since the last save (spec A14, A10)", () => {
  const ctx = { stockTouched: false };

  it("a field is changed when it differs from what the server last took (A14)", () => {
    const opened = { ...(values as object), name: "Abaya", price: 800 } as never;
    const now = { ...(opened as object), price: 899 } as never;
    expect(changedFields(now, baseline(opened, ctx), new Map(), ctx)).toEqual({ price: 899 });
  });

  it("a price box cleared before anything was typed is no change, so no draft is made (A10)", () => {
    const opened = { ...(values as object), name: "" } as never;
    const blank = { ...(opened as object), price: Number.NaN, weight: Number.NaN } as never;
    expect(changedFields(blank, baseline(opened, ctx), new Map(), ctx)).toEqual({});
  });

  it("a field refused with this very value waits until the seller edits it again (R15)", () => {
    const opened = { ...(values as object), name: "" } as never;
    const now = { ...(values as object), sku: "KUR-014", name: "Abaya" } as never;
    const refused = new Map([["sku", JSON.stringify("KUR-014")]]);
    expect(changedFields(now, baseline(opened, ctx), refused, ctx)).toEqual({ name: "Abaya" });
    expect(changedFields({ ...(now as object), sku: "KUR-015" } as never, baseline(opened, ctx), refused, ctx)).toEqual({ name: "Abaya", sku: "KUR-015" });
  });

  it("a queued payload value comes back as the form holds it (A14)", () => {
    expect(formValue("price", null)).toBe(0);
    expect(formValue("categoryId", null)).toBe("");
    expect(formValue("mrp", null)).toBeNull();
    expect(formValue("name", "Abaya")).toBe("Abaya");
  });
});

describe("where a draft opens (spec A1, Q15)", () => {
  it("at the step last left, else the first step holding something missing, else the first (A1)", () => {
    expect(openingStep("price", ["photo"])).toBe("price");
    expect(openingStep(null, [SALE_ITEM.WEIGHT, SALE_ITEM.DESCRIPTION])).toBe("what");
    expect(openingStep(null, [SALE_ITEM.WEIGHT])).toBe("price");
    expect(openingStep(null, [])).toBe("photos");
    expect(openingStep("nonsense" as never, [SALE_ITEM.NAME])).toBe("what");
  });

  it("each missing item belongs to the step that holds it (S3)", () => {
    expect(saleItemStep(SALE_ITEM.PHOTO)).toBe("photos");
    expect(saleItemStep(SALE_ITEM.CATEGORY)).toBe("what");
    expect(saleItemStep(SALE_ITEM.STOCK)).toBe("price");
    expect(saleItemStep(SALE_ITEM.WEIGHT)).toBe("price");
    expect(saleItemStep(SALE_ITEM.DESCRIPTION)).toBe("what");
  });
});
