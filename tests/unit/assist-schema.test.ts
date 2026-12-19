/**
 * The suggest request is parsed, never cast (Invariant 4; ai-listing-assist D16): one device-made id, the notes, nothing else.
 */
import { describe, expect, it } from "vitest";
import { suggestRequestSchema } from "@/lib/validation/schemas/assist.schema";

const askId = "6f1c1f0e-8a5b-4d34-9d5e-3c2b1a0f9e8d";

describe("the suggest request", () => {
  it("takes an ask id and notes, and notes may be left out", () => {
    expect(suggestRequestSchema.parse({ askId, notes: " cotton kurta " })).toEqual({ askId, notes: "cotton kurta" });
    expect(suggestRequestSchema.parse({ askId })).toEqual({ askId, notes: "" });
  });

  it("refuses an ask id that is not a uuid, a missing one and notes past 2,000 characters (spec A10, Q22)", () => {
    expect(suggestRequestSchema.safeParse({ askId: "again" }).success).toBe(false);
    expect(suggestRequestSchema.safeParse({}).success).toBe(false);
    expect(suggestRequestSchema.safeParse({ askId, notes: "x".repeat(2_001) }).success).toBe(false);
    expect(suggestRequestSchema.safeParse({ askId, notes: "x".repeat(2_000) }).success).toBe(true);
  });

  it("names no photo, no model and no field to fill: anything else is refused (Q35)", () => {
    for (const extra of [{ photos: ["a"] }, { imageAssetIds: ["a"] }, { model: "x" }, { name: "x" }, { attempt: 9 }]) {
      expect(suggestRequestSchema.safeParse({ askId, ...extra }).success, JSON.stringify(extra)).toBe(false);
    }
  });
});
