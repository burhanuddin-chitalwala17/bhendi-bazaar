/**
 * listing-drafts U8: the pure rules of a draft: what Put on sale needs (D12), what a draft body may carry (D10)
 * and which columns a draft write names (D11).
 */
import { describe, expect, it } from "vitest";
import { saleMinimum } from "@server/catalog/product.sale-minimum";
import { SALE_ITEM } from "@server/catalog/product-draft.types";
import { draftColumns, draftMediaWrite, hasContent } from "@server/catalog/product-draft.shape";
import { DRAFT_FIELD_KEYS, productDraftCreateSchema, productDraftSaveSchema, teamProductDraftCreateSchema } from "@/lib/validation/schemas/product-draft.schema";
import { putOnSaleSchema, teamPutOnSaleSchema } from "@/lib/validation/schemas/put-on-sale.schema";

const COMPLETE = { thumbnail: "https://x/p.jpg", name: "Abaya", categoryId: "c1", price: 89_900, weight: 0.4, description: "Cotton" };

describe("saleMinimum: what Put on sale needs", () => {
  it("a complete draft lacks nothing, and stock at zero counts as recorded (spec A5, Q2)", () => {
    expect(saleMinimum(COMPLETE, 1)).toEqual([]);
  });

  it("lists every missing item in programme Q12's order (spec A3)", () => {
    expect(saleMinimum({ thumbnail: null, name: null, categoryId: null, price: null, weight: null, description: null }, 0)).toEqual([
      SALE_ITEM.PHOTO, SALE_ITEM.NAME, SALE_ITEM.CATEGORY, SALE_ITEM.PRICE, SALE_ITEM.STOCK, SALE_ITEM.WEIGHT, SALE_ITEM.DESCRIPTION,
    ]);
  });

  it("a weight of null or 0 is missing, never a default (spec A3, R4)", () => {
    expect(saleMinimum({ ...COMPLETE, weight: null }, 1)).toEqual([SALE_ITEM.WEIGHT]);
    expect(saleMinimum({ ...COMPLETE, weight: 0 }, 1)).toEqual([SALE_ITEM.WEIGHT]);
  });

  it("a blank name or description is missing", () => {
    expect(saleMinimum({ ...COMPLETE, name: "  ", description: " " }, 1)).toEqual([SALE_ITEM.NAME, SALE_ITEM.DESCRIPTION]);
  });

  it("no stock row is missing stock; one row is enough whatever its quantity (spec A5)", () => {
    expect(saleMinimum(COMPLETE, 0)).toEqual([SALE_ITEM.STOCK]);
  });

  it("a price of 0 is missing", () => {
    expect(saleMinimum({ ...COMPLETE, price: 0 }, 1)).toEqual([SALE_ITEM.PRICE]);
  });
});

describe("the draft schema (D10)", () => {
  it("refuses every server-owned field instead of ignoring it (Invariant 4)", () => {
    for (const field of ["slug", "putOnSaleAt", "madeAsDraft", "version", "thumbnail", "archivedAt", "orgId", "productType", "teamEditedAt"]) {
      expect(productDraftSaveSchema.safeParse({ seenVersion: 0, [field]: "x" }).success, field).toBe(false);
      expect(productDraftCreateSchema.safeParse({ [field]: "x" }).success, field).toBe(false);
    }
  });

  it("create and patch accept the same fields, apart from copyFrom and seenVersion (Invariant 4's symmetry)", () => {
    for (const key of DRAFT_FIELD_KEYS) {
      const probe = { [key]: key === "draftStep" ? "photos" : undefined };
      expect(productDraftCreateSchema.safeParse(probe).success, `create ${key}`).toBe(true);
      expect(productDraftSaveSchema.safeParse({ seenVersion: 0, ...probe }).success, `save ${key}`).toBe(true);
    }
    // Each schema is strict, so the one field each adds is refused by the other.
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, copyFrom: "p1" }).success).toBe(false);
    expect(productDraftCreateSchema.safeParse({ seenVersion: 0 }).success).toBe(false);
  });

  it("the team's twins stay strict and need a reason (Invariant 4)", () => {
    expect(teamProductDraftCreateSchema.safeParse({ name: "x", reason: "Shop asked" }).success).toBe(true);
    expect(teamProductDraftCreateSchema.safeParse({ name: "x" }).success).toBe(false);
    expect(teamProductDraftCreateSchema.safeParse({ name: "x", reason: "Shop asked", slug: "x" }).success).toBe(false);
    expect(teamPutOnSaleSchema.safeParse({ seenVersion: 0, reason: "Photos checked", orgId: "o" }).success).toBe(false);
    expect(teamPutOnSaleSchema.safeParse({ seenVersion: 0 }).success).toBe(false);
  });

  it("takes only a known step key", () => {
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, draftStep: "price" }).success).toBe(true);
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, draftStep: "checkout" }).success).toBe(false);
  });

  it("caps the active seconds of one call at 900 (D10)", () => {
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, activeSeconds: 900 }).success).toBe(true);
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, activeSeconds: 901 }).success).toBe(false);
  });

  it("a save needs the version the device holds; a body may name one field alone", () => {
    expect(productDraftSaveSchema.safeParse({ name: "Abaya" }).success).toBe(false);
    expect(productDraftSaveSchema.safeParse({ seenVersion: 3, name: "Abaya" }).success).toBe(true);
  });

  it("a price that cannot be read is refused in the seller's words (spec R15)", () => {
    const parsed = productDraftSaveSchema.safeParse({ seenVersion: 0, price: -4 });
    expect(parsed.success).toBe(false);
    expect(JSON.stringify(parsed.error?.issues)).toContain("We couldn't read this price");
  });

  it("a sale price at or above the price is refused at the sale price (spec R15)", () => {
    const parsed = productDraftSaveSchema.safeParse({ seenVersion: 0, price: 500, salePrice: 500 });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(["salePrice"]);
  });

  it("a draft's gallery may be empty or have no cover, and a weight may be cleared (spec A3)", () => {
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, media: [], weight: null }).success).toBe(true);
    expect(productDraftSaveSchema.safeParse({ seenVersion: 0, media: [{ kind: "IMAGE", ref: "a", isThumbnail: false }] }).success).toBe(true);
  });

  it("Put on sale takes a version and optionally a sale price, nothing else", () => {
    expect(putOnSaleSchema.safeParse({ seenVersion: 1 }).success).toBe(true);
    expect(putOnSaleSchema.safeParse({ seenVersion: 1, slug: "x" }).success).toBe(false);
  });
});

describe("the draft shape (D11)", () => {
  it("a draft write names columns and never a slug, putOnSaleAt, madeAsDraft or version (Invariant 4)", () => {
    const columns = draftColumns({ name: " Abaya ", price: 1, draftStep: "price", sku: " " });
    expect(Object.keys(columns).filter((k) => ["slug", "putOnSaleAt", "madeAsDraft", "version", "thumbnail", "orgId"].includes(k))).toEqual([]);
    expect(columns).toMatchObject({ name: "Abaya", sku: null, draftStep: "price" });
  });

  it("an absent field is left alone and a blank one clears it", () => {
    const columns = draftColumns({ description: "" });
    expect(columns.description).toBeNull();
    expect(columns.name).toBeUndefined();
  });

  it("the gallery's cover is the chosen one, else the first photograph, else none", () => {
    expect(draftMediaWrite([]).thumbnail).toBeNull();
    expect(draftMediaWrite([{ kind: "YOUTUBE", ref: "v", isThumbnail: false }, { kind: "IMAGE", ref: "a", isThumbnail: false }]).thumbnail).toBe("a");
    expect(draftMediaWrite([{ kind: "IMAGE", ref: "a", isThumbnail: false }, { kind: "IMAGE", ref: "b", isThumbnail: true }]).thumbnail).toBe("b");
  });

  it("only a change makes a draft: how it was made is not one (R1, spec A10)", () => {
    expect(hasContent({ copyFrom: "p1" })).toBe(false);
    expect(hasContent({ draftStep: "photos", activeSeconds: 4, stepChanged: true })).toBe(false);
    expect(hasContent({ copyFrom: "p1", name: "x" })).toBe(true);
  });
});
