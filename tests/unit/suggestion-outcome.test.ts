/**
 * Kept, edited, cleared (ai-listing-assist D17; spec A14, R16): each field a suggestion filled is compared with the
 * reply of the ledger row its mark names, never "the latest row".
 */
import { describe, expect, it } from "vitest";
import { outcomeCounts, suggestedWith } from "@server/listing/suggestion-outcome";

const replies = new Map([
  ["w1", { name: "Blue cotton kurta", description: "A blue kurta. Soft cotton.", keyFeatures: ["Cotton", "Blue"], categoryId: "leaf-kurtas" }],
  ["w2", { name: "Other name", description: "Other text", keyFeatures: ["Other"], categoryId: "leaf-other" }],
]);

describe("what a put-on-sale product did with its suggestion (spec A14)", () => {
  it("two kept, one edited, none cleared", () => {
    const counts = outcomeCounts(
      { name: "w1", description: "w1", keyFeatures: "w1" },
      { name: "Blue cotton kurta", description: "My own words", keyFeatures: ["Cotton", "Blue"] },
      replies,
    );
    expect(counts).toEqual({ kept: 2, edited: 1, cleared: 0 });
  });

  it("an emptied field is cleared, not edited", () => {
    expect(outcomeCounts({ name: "w1", keyFeatures: "w1" }, { name: "  ", keyFeatures: [] }, replies)).toEqual({ kept: 0, edited: 0, cleared: 2 });
    expect(outcomeCounts({ categoryId: "w1" }, { categoryId: null }, replies)).toEqual({ kept: 0, edited: 0, cleared: 1 });
  });

  it("a field is compared with the reply its own mark names", () => {
    // Held against w2's reply, this name is an edit; against w1's it would be kept.
    expect(outcomeCounts({ name: "w2" }, { name: "Blue cotton kurta" }, replies)).toEqual({ kept: 0, edited: 1, cleared: 0 });
  });

  it("whitespace around kept text is not an edit, and a different category is", () => {
    expect(outcomeCounts({ description: "w1", categoryId: "w1" }, { description: "  A blue kurta. Soft cotton. ", categoryId: "leaf-other" }, replies)).toEqual({ kept: 1, edited: 1, cleared: 0 });
  });

  it("key features are kept only as the same list in the same order", () => {
    expect(outcomeCounts({ keyFeatures: "w1" }, { keyFeatures: ["Blue", "Cotton"] }, replies)).toEqual({ kept: 0, edited: 1, cleared: 0 });
  });

  it("a mark whose reply is gone, or a field the form did not send, counts for nothing", () => {
    expect(outcomeCounts({ name: "missing", description: "w1" }, { name: "x" }, replies)).toEqual({ kept: 0, edited: 0, cleared: 0 });
  });
});

describe("the fields a draft's suggestions filled (spec A14)", () => {
  const asks = [
    { writingId: "w1", appliedFields: ["name", "description"] },
    { writingId: "w2", appliedFields: ["description", "keyFeatures"] },
  ];

  it("takes the latest ask that filled each field, and a held mark over any ask", () => {
    expect(suggestedWith({}, asks)).toEqual({ name: "w1", description: "w2", keyFeatures: "w2" });
    expect(suggestedWith({ name: "w2" }, asks)).toEqual({ name: "w2", description: "w2", keyFeatures: "w2" });
  });

  it("ignores an ask that filled nothing, and any field outside the four", () => {
    expect(suggestedWith({}, [{ writingId: "w1", appliedFields: [] }, { writingId: null, appliedFields: ["name"] }, { writingId: "w3", appliedFields: ["price"] }])).toEqual({});
  });
});
