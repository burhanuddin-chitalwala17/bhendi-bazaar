/**
 * A reply is stripped, then parsed field by field against the product save's own limits, and never
 * repaired (ai-listing-assist trd D6; spec A8, A9; programme Q45).
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { KEY_FEATURES_MAX, PRODUCT_NAME_MAX } from "@server/catalog/product-text-limits";
import { listingSuggestReplySchema, parseListingSuggestReply, replyJsonSchema, REPLY_OUTCOME } from "@server/content/writing/reply";

const CATEGORIES = new Set(["leaf-kurtas", "leaf-dupattas"]);
const good = {
  name: "Blue cotton kurta",
  description: "A blue kurta with white thread work on the neck.",
  keyFeatures: ["Cotton", "Thread work on the neck"],
  categoryId: "leaf-kurtas",
};

describe("parsing a listing suggestion", () => {
  it("keeps a reply whose every field is within the save's limits", () => {
    expect(parseListingSuggestReply(good, CATEGORIES)).toEqual({
      reply: good,
      droppedFields: [],
      contactStripped: false,
      outcome: REPLY_OUTCOME.DONE,
    });
  });

  it("drops a category that is not a live leaf (spec A8, programme Q45)", () => {
    const parsed = parseListingSuggestReply({ ...good, categoryId: "made-up" }, CATEGORIES);
    expect(parsed.reply.categoryId).toBeUndefined();
    expect(parsed.droppedFields).toEqual(["categoryId"]);
    expect(parsed.outcome).toBe(REPLY_OUTCOME.PARTLY_DROPPED);
  });

  it("strips before parsing, so a name that was only a phone number is dropped, not stored short (spec A9)", () => {
    const parsed = parseListingSuggestReply({ ...good, name: "9876543210", description: "Call ९८७६५४३२१० for colours." }, CATEGORIES);
    expect(parsed.reply.name).toBeUndefined();
    expect(parsed.reply.description).toBe("Call for colours.");
    expect(parsed.droppedFields).toEqual(["name"]);
    expect(parsed.contactStripped).toBe(true);
  });

  it("drops a key feature emptied by stripping, keeping the rest", () => {
    const parsed = parseListingSuggestReply({ ...good, keyFeatures: ["Cotton", "insta: @kurtahouse"] }, CATEGORIES);
    expect(parsed.reply.keyFeatures).toEqual(["Cotton"]);
    expect(parsed.contactStripped).toBe(true);
  });

  it("drops a field past the save's limits rather than cutting it", () => {
    const parsed = parseListingSuggestReply(
      { ...good, name: "x".repeat(PRODUCT_NAME_MAX + 1), keyFeatures: Array.from({ length: KEY_FEATURES_MAX + 1 }, (_, i) => `Point ${i}`) },
      CATEGORIES,
    );
    expect(parsed.droppedFields).toEqual(["name", "keyFeatures"]);
  });

  it("ignores fields it never asked for, such as a price (spec R4)", () => {
    const parsed = parseListingSuggestReply({ ...good, price: 499, sku: "K-1" }, CATEGORIES);
    expect(parsed.reply).toEqual(good);
  });

  it("is DROPPED when nothing survives, whatever the reply's shape", () => {
    for (const raw of [null, "text", [], { name: 3 }]) {
      const parsed = parseListingSuggestReply(raw, CATEGORIES);
      expect(parsed.outcome).toBe(REPLY_OUTCOME.DROPPED);
      expect(parsed.reply).toEqual({});
    }
  });
});

describe("the JSON schema the model is sent", () => {
  it("is derived from the reply schema, without `$schema`", () => {
    const schema = replyJsonSchema(listingSuggestReplySchema);
    expect(schema).not.toHaveProperty("$schema");
    expect(schema).toMatchObject({ type: "object", required: ["name", "description", "keyFeatures", "categoryId"] });
    expect(replyJsonSchema(z.object({ a: z.string() }))).toMatchObject({ properties: { a: { type: "string" } } });
  });
});
