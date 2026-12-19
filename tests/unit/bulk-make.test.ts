/**
 * bulk-photo-drop U3: the groups become the products to make (D5), a colour is its own product in one family (programme Q14),
 * the colour a model wrote becomes the list's key, BULK_SUGGEST is the form's ask on the half-price tier, and the new bodies parse strictly.
 */
import { describe, expect, it } from "vitest";
import { colourAnswer, coloursOf, planProducts, type PlannedGroup } from "@server/listing/bulk/make";
import { PURPOSES, DEFAULT_WRITING_MODELS } from "@server/content/writing/registry";
import { CODECS } from "@server/content/writing/codecs";
import { promptFor, LISTING_SUGGEST_PROMPT_VERSION } from "@server/content/writing/prompts";
import { idempotencyKeyFor } from "@server/content/writing/port";
import { WRITING_PURPOSE, WRITING_TIER, type WritingRequest } from "@server/content/writing/writing.types";
import { bulkMakeSpec } from "@server/shared/jobs/bulk-make.job";
import { bulkSuggestSpec } from "@server/shared/jobs/bulk-suggest.job";
import { BULK_JOB_PRIORITY } from "@server/shared/jobs/bulk-sort.job";
import { batchMakeSchema, batchSuggestRetrySchema } from "@/lib/validation/schemas/listing-batch.schema";

const g = (over: Partial<PlannedGroup> = {}): PlannedGroup => ({ id: "g1", label: "Kurta", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["a"], ...over });

describe("which products a batch's groups make (spec A5, D5)", () => {
  it("a plain group is one product as it stands", () => {
    expect(planProducts([g({ photoAssetIds: ["a", "b"] })], [])).toEqual([{ label: "Kurta", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["a", "b"] }]);
  });

  it("a Not sure group makes nothing", () => {
    expect(planProducts([g({ notSure: true, label: "Not sure" })], [])).toEqual([]);
  });

  it("a family of three colours is three products sharing one key, each with its own photos", () => {
    const planned = planProducts([g({ familyKey: "block", photoAssetIds: ["a", "b", "c", "d"], colours: { a: "Blue", b: "Blue", c: "Red", d: "Green" } })], []);
    expect(planned.map((p) => p.photoAssetIds)).toEqual([["a", "b"], ["c"], ["d"]]);
    expect(new Set(planned.map((p) => p.familyKey)).size).toBe(1);
    expect(planned[0]!.familyKey).toBe("family:g1");
    expect(planned.map((p) => coloursOf(p))).toEqual([["Blue"], ["Red"], ["Green"]]);
  });

  it("a photo with no colour named goes with the first colour", () => {
    const planned = planProducts([g({ familyKey: "k", photoAssetIds: ["a", "b", "c"], colours: { b: "Red", c: "Blue" } })], []);
    expect(planned.map((p) => p.photoAssetIds)).toEqual([["a", "b"], ["c"]]);
  });

  it("a family key with one colour, or held by one product alone, is no family", () => {
    const one = planProducts([g({ familyKey: "k", colours: { a: "Blue" } })], []);
    expect(one).toEqual([{ label: "Kurta", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["a"] }]);
  });

  it("two plain groups sharing a key stay a family, and a retry keeps the made colours' family whole", () => {
    const pair = planProducts([g({ id: "x", familyKey: "k" }), g({ id: "y", familyKey: "k", photoAssetIds: ["b"] })], []);
    expect(pair.every((p) => p.familyKey === "k")).toBe(true);
    const retry = planProducts([g({ id: "y", familyKey: "k", photoAssetIds: ["b"] })], ["k"]);
    expect(retry[0]!.familyKey).toBe("k");
  });

  it("a colour the model wrote becomes the list's key when the name matches one", () => {
    const options = [{ key: "navy-blue", label: "Navy Blue" }, { key: "red", label: "Red" }];
    expect(colourAnswer(" navy blue ", options)).toBe("navy-blue");
    expect(colourAnswer("RED", options)).toBe("red");
    expect(colourAnswer("Mustard", options)).toBe("Mustard");
  });
});

describe("BULK_SUGGEST is the form's ask in the background (D5)", () => {
  const request = (purpose: WritingRequest["purpose"], tier?: WritingRequest["tier"]): WritingRequest => ({
    purpose, orgId: "o", subjectKey: "product:p", attempt: 1, input: { notes: "", categories: [{ id: "c", path: "Kurta" }] }, imageAssetIds: ["a"], ...(tier ? { tier } : {}),
  });

  it("runs on the Flex tier with the form's reply, prompt and model", () => {
    expect(PURPOSES[WRITING_PURPOSE.BULK_SUGGEST].tier).toBe(WRITING_TIER.FLEX);
    expect(PURPOSES[WRITING_PURPOSE.BULK_SUGGEST].maxPhotos).toBe(PURPOSES[WRITING_PURPOSE.LISTING_SUGGEST].maxPhotos);
    expect(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.BULK_SUGGEST]).toEqual(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.LISTING_SUGGEST]);
    expect(CODECS[WRITING_PURPOSE.BULK_SUGGEST]).toBe(CODECS[WRITING_PURPOSE.LISTING_SUGGEST]);
    expect(promptFor(request(WRITING_PURPOSE.BULK_SUGGEST)).version).toBe(LISTING_SUGGEST_PROMPT_VERSION);
  });

  it("the standard-tier fallback is its own call under its own key, and the purpose is part of the key", () => {
    expect(idempotencyKeyFor(request(WRITING_PURPOSE.BULK_SUGGEST))).not.toBe(idempotencyKeyFor(request(WRITING_PURPOSE.BULK_SUGGEST, WRITING_TIER.STANDARD)));
    expect(idempotencyKeyFor(request(WRITING_PURPOSE.BULK_SUGGEST))).not.toBe(idempotencyKeyFor(request(WRITING_PURPOSE.LISTING_SUGGEST)));
  });
});

describe("the make and suggest jobs wait behind every other job (H7)", () => {
  it("are below the default, grouped by the shop, and retried", () => {
    const payload = { orgId: "o", batchId: "b", groupId: "g" };
    expect(BULK_JOB_PRIORITY).toBeLessThan(0);
    for (const spec of [bulkMakeSpec, bulkSuggestSpec]) {
      expect(spec.priority?.(payload as never)).toBe(BULK_JOB_PRIORITY);
      expect(spec.group?.(payload as never)).toBe("o");
      expect(spec.retry?.limit).toBeGreaterThanOrEqual(1);
    }
  });

  it("the bodies are strict: nothing but the count, and a uuid for the ask", () => {
    expect(batchMakeSchema.safeParse({ activeSeconds: 12 }).success).toBe(true);
    expect(batchMakeSchema.safeParse({ orgId: "other" }).success).toBe(false);
    expect(batchSuggestRetrySchema.safeParse({ askId: "not-a-uuid" }).success).toBe(false);
    expect(batchSuggestRetrySchema.safeParse({ askId: crypto.randomUUID(), productId: "p" }).success).toBe(false);
    expect(batchSuggestRetrySchema.parse({ askId: crypto.randomUUID() }).notes).toBe("");
  });
});
