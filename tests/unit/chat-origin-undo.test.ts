import { describe, expect, it } from "vitest";

import { originOf, readHoldsAnswer, readHoldsPack, readKey } from "@server/listing/chat/chat-origin";
import { previousOf, undoChange } from "@server/listing/chat/chat-undo";
import { isOwnOrigin } from "@server/listing/listing-facts";
import { fillFacts, ownValues, takeOwnership } from "@server/listing/fill-facts";
import type { ProductChangeBasis } from "@server/catalog/product-change.types";

const basis = (over: Partial<ProductChangeBasis> = {}): ProductChangeBasis => ({
  id: "p1", orgId: "o1", onSale: false, archived: false, version: 3, name: "Kurta", description: null, keyFeatures: [], categoryId: "c1", productType: "kurta", kind: null,
  price: 50_000, mrpPaise: null, markdownPaise: null, weight: 0.4, facts: {}, measurements: {}, stock: [], tags: [], flags: [], media: [], sku: null, barcode: null,
  currency: "INR", lowStockThreshold: 5, familyId: null, brandId: null, ...over,
});

describe("the origin of a read answer is the server's word, from the stored read only (D3, Q18)", () => {
  const read = { intent: "ANSWER", fact: "material", answers: ["cotton"] };
  it("a read holds an answer only for its fact and a permitted value it read", () => {
    expect(readHoldsAnswer(read, "material", "cotton")).toBe(true);
    expect(readHoldsAnswer(read, "material", "silk")).toBe(false);
    expect(readHoldsAnswer(read, "pattern", "cotton")).toBe(false);
    expect(readHoldsAnswer({ ...read, intent: "NUMBERS" }, "material", "cotton")).toBe(false);
    expect(readHoldsAnswer(null, "material", "cotton")).toBe(false);
    expect(readHoldsAnswer("cotton", "material", "cotton")).toBe(false);
  });
  it("a set of 3 is the assistant's only when the read said a set of exactly 3", () => {
    expect(readHoldsPack({ intent: "NUMBERS", perSet: { count: 3 } }, 3)).toBe(true);
    expect(readHoldsPack({ intent: "NUMBERS", perSet: { count: 4 } }, 3)).toBe(false);
    expect(readHoldsPack({ intent: "NUMBERS" }, 3)).toBe(false);
  });
  it("assistant when held, else the shop's own; the read's key names the product", () => {
    expect(originOf(true)).toBe("assistant");
    expect(originOf(false)).toBe("product");
    expect(readKey("p1", "a1")).toBe("chat:p1:a1");
  });
});

describe("assistant and copy answers are the product's own (D5)", () => {
  it("both count as own origins; a brand's, family's and default's do not", () => {
    for (const origin of ["product", "marketplace", "assistant", "copy"]) expect(isOwnOrigin(origin)).toBe(true);
    for (const origin of ["brand", "family", "defaults", "nonsense", undefined]) expect(isOwnOrigin(origin)).toBe(false);
  });
  it("ownValues returns own answers and remembers only the origins a plain save would lose", () => {
    const stored = { a: { value: "x", origin: "assistant" }, b: { value: 2, origin: "copy" }, c: { value: "y", origin: "product" }, d: { value: "z", origin: "brand" }, e: { value: { nested: 1 }, origin: "product" } };
    expect(ownValues(stored)).toEqual({ values: { a: "x", b: 2, c: "y" }, origins: { a: "assistant", b: "copy" } });
    expect(ownValues(null)).toEqual({ values: {}, origins: {} });
  });
  it("a given origin replaces product for that key only, in the fill and in the ownership step", () => {
    const filled = fillFacts({ a: "x", b: "y" }, [], ["a", "b"], { a: "copy" });
    expect(filled.a?.origin).toBe("copy");
    expect(filled.b?.origin).toBe("product");
    expect(takeOwnership({ a: { value: 1, origin: "brand" }, b: { value: 2, origin: "brand" } }, ["a", "b"], { b: "assistant" })).toEqual({ a: { value: 1, origin: "product" }, b: { value: 2, origin: "assistant" } });
  });
});

describe("what Undo records and writes back (Q3, D3, D7)", () => {
  it("records only what the set touches, with the origin each answer had, and nothing for an answer the product did not hold", () => {
    const held = basis({ facts: { material: { value: "silk", origin: "copy" }, colour: { value: "blue", origin: "brand" } } });
    const { previous } = previousOf(held, { seenVersion: 3, facts: { material: "cotton", colour: "red", fit: "slim" } }, "ANSWERS", ["material", "colour", "fit"]);
    expect(previous.facts).toEqual({ material: { value: "silk", origin: "copy" }, colour: null, fit: null });
    expect(previous.money).toBeUndefined();
    expect(previous.weight).toBeUndefined();
  });
  it("an answer taken back sends null so it fills from its level again, and a copy's origin is restored", () => {
    const { previous } = previousOf(basis({ facts: { material: { value: "silk", origin: "copy" } } }), { seenVersion: 3, facts: { material: "cotton", fit: "slim" } }, "ANSWERS", ["material", "fit"]);
    const back = undoChange(previous, null, 4);
    expect(back).toMatchObject({ seenVersion: 4, facts: { material: "silk", fit: null }, answerOrigins: { material: "copy" } });
  });
  it("money goes back in rupees, weight in kilograms, and each stock row is compared against what the set saved", () => {
    const { previous, stock } = previousOf(
      basis({ stock: [{ orgAddressId: "l1", quantity: 2 }] }),
      { seenVersion: 3, price: 150, weightKg: 0.3, stock: [{ orgAddressId: "l1", quantity: 5 }, { orgAddressId: "l2", quantity: 1 }] },
      "NUMBERS", ["price", "stock", "weight"],
    );
    expect(previous.money).toEqual({ price: 50_000 });
    const back = undoChange(previous, stock, 4);
    expect(back.price).toBe(500);
    expect(back.weightKg).toBe(0.4);
    expect(back.stock).toEqual([{ orgAddressId: "l1", quantity: 2, seenQuantity: 5 }, { orgAddressId: "l2", quantity: null, seenQuantity: 1 }]);
  });
  it("on sale the two figures are what the form shows, and a row saved at zero has no count to compare", () => {
    const { previous, stock } = previousOf(basis({ onSale: true, price: 50_000, mrpPaise: 60_000, markdownPaise: 45_000, stock: [{ orgAddressId: "l1", quantity: 2 }] }), { seenVersion: 3, price: 400, stock: [{ orgAddressId: "l1", quantity: 0 }] }, "NUMBERS", ["price", "stock"]);
    expect(previous.money).toEqual({ price: 45_000, mrpPaise: 60_000 });
    expect(undoChange(previous, stock, 4).stock).toEqual([{ orgAddressId: "l1", quantity: 2 }]);
  });
});
