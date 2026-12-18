/**
 * ai-listing-assist U4 (D15): the marks map and the one statement that applies a suggestion, as pure rules.
 * Spec A3 (only empty fields), A4 (an edit clears its mark), A5 (saving clears), A7 (nothing but the four fields).
 */
import { describe, expect, it } from "vitest";
import { asMarks, nextMarks, writtenSuggestionFields } from "@server/catalog/suggestion-marks";
import { SUGGESTION_FIELDS } from "@server/catalog/suggestion-marks.types";
import { applySuggestionSql } from "@server/catalog/product-suggestion.sql";
import { refusedWrites } from "@server/shared/quiet-writes";
import { draftColumns } from "@server/catalog/product-draft.shape";
import { productDraftCreateSchema, productDraftSaveSchema } from "@/lib/validation/schemas/product-draft.schema";
import { productEditSchema, teamProductEditSchema } from "@/lib/validation/schemas/product.schema";

describe("the marks map (D15)", () => {
  it("is a closed set of four fields (spec A7)", () => {
    expect([...SUGGESTION_FIELDS]).toEqual(["name", "description", "keyFeatures", "categoryId"]);
  });

  it("reads a stored map as the closed set and drops anything else (spec A4)", () => {
    expect(asMarks({ name: "w1", price: "w2", description: 7, keyFeatures: "" })).toEqual({ name: "w1" });
    expect(asMarks(null)).toEqual({});
    expect(asMarks(["name"])).toEqual({});
  });

  it("a field the save writes loses its mark unless the same save marks it (spec A4)", () => {
    const held = { name: "w1", description: "w1" };
    expect(nextMarks(held, ["name"])).toEqual({ description: "w1" });
    expect(nextMarks(held, ["name"], { name: "w2" })).toEqual({ name: "w2", description: "w1" });
  });

  it("a mark given for a field the save does not write names nothing it holds, so it is dropped (spec A4)", () => {
    expect(nextMarks({}, ["name"], { description: "w1" })).toEqual({});
  });

  it("a save that writes no suggestion field keeps every mark (spec A4)", () => {
    expect(nextMarks({ name: "w1" }, [])).toEqual({ name: "w1" });
  });

  it("finds the suggestion fields a write names, a cleared one included (spec A4)", () => {
    expect(writtenSuggestionFields({ name: "", categoryId: null, price: 1 } as never)).toEqual(["name", "categoryId"]);
  });
});

describe("applying a suggestion (D15)", () => {
  const sqlText = (fill: object) => applySuggestionSql("p1", "o1", "w1", fill)?.sql ?? "";

  it("is quiet: the draft scope refuses none of its writes, so it clears no cached read (spec A3)", () => {
    expect(refusedWrites(sqlText({ name: "Kurta", description: "d", keyFeatures: ["a"], categoryId: "c" }))).toEqual([]);
  });

  it("names nothing to write when no field is offered (spec A3)", () => {
    expect(applySuggestionSql("p1", "o1", "w1", {})).toBeNull();
    expect(applySuggestionSql("p1", "o1", "w1", { name: "   " })).toBeNull();
  });

  it("is one UPDATE of a draft that never touches the version (spec A3)", () => {
    const sql = sqlText({ name: "Kurta" });
    expect(sql.match(/\bUPDATE\b/g)?.length).toBe(1 + 1); // the draft's UPDATE and the lock's FOR UPDATE
    expect(sql).toContain(`"putOnSaleAt" IS NULL`);
    expect(sql).not.toContain(`"version"`);
  });

  it("sets only the fields offered, and never a price, weight, brand, barcode or SKU, even when passed (spec A7)", () => {
    const sql = sqlText({ name: "Kurta", price: 1, mrpPaise: 1, weight: 1, brandId: "b", barcode: "1", sku: "s", facts: {} });
    for (const column of ["price", "mrpPaise", "weight", "brandId", "barcode", "sku", "stock"]) expect(sql, column).not.toContain(`"${column}"`);
    expect(sql).not.toContain(`"description" =`);
    expect(sql).not.toContain(`"categoryId" =`);
  });

  it("sets the category only when it is offered, so the type trigger fires only then (spec A3)", () => {
    expect(sqlText({ name: "Kurta" })).not.toContain(`"categoryId"`);
    expect(sqlText({ categoryId: "c1" })).toContain(`"categoryId" =`);
  });
});

describe("what the saves accept (D15)", () => {
  const marks = { name: "w1" };

  it("a draft create and a draft save both take a closed set of marks, and nothing else (spec A4)", () => {
    expect(productDraftCreateSchema.safeParse({ name: "x", suggestionMarks: marks }).success).toBe(true);
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, suggestionMarks: marks }).success).toBe(true);
    for (const bad of [{ price: "w1" }, { name: 3 }, { name: "" }, []]) {
      expect(productDraftSaveSchema.safeParse({ seenVersion: 0, suggestionMarks: bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("the save of a product on sale, the shop's and the team's, takes the same marks (spec A5)", () => {
    const edit = { name: "Kurta", description: "Cotton", price: 10, orgId: "o", categoryId: "c", weight: 1, media: [{ kind: "IMAGE", ref: "https://x/p.jpg", isThumbnail: true }], stockLocations: [{ orgAddressId: "a", quantity: 1 }], seenVersion: 0 };
    expect(productEditSchema.safeParse({ ...edit, suggestionMarks: marks }).success).toBe(true);
    expect(productEditSchema.safeParse({ ...edit, suggestionMarks: { price: "w1" } }).success).toBe(false);
    const { orgId: _org, ...team } = edit;
    expect(teamProductEditSchema.safeParse({ ...team, reason: "Shop asked", suggestionMarks: marks }).success).toBe(true);
  });

  it("a mark is never a column the draft write names (spec A4)", () => {
    expect(draftColumns({ name: "x", suggestionMarks: marks } as never)).not.toHaveProperty("suggestionMarks");
  });
});
