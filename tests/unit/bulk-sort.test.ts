/**
 * bulk-photo-drop U2: the sorting reply is parsed so no photo is ever lost (A1, H1, programme Q16), the Flex tier prices at
 * half and is its own call (Q4, D3), the group edits' rules hold (A4, D4), and the bodies parse strictly.
 */
import { describe, expect, it } from "vitest";
import { parseBulkGroupReply, BULK_LABEL_MAX, REPLY_OUTCOME } from "@server/content/writing/reply";
import { bulkGroupPrompt, BULK_GROUP_PROMPT_VERSION } from "@server/content/writing/prompts";
import { PURPOSES, WRITING_MODELS, priceFor, writingModelById } from "@server/content/writing/registry";
import { WRITING_PURPOSE, WRITING_TIER } from "@server/content/writing/writing.types";
import { idempotencyKeyFor } from "@server/content/writing/port";
import { tokenPriceMicroUsd } from "@server/content/writing/pricing";
import { checkGroups, groupsFromReply, oneGroup, productCount, tidyGroup } from "@server/listing/bulk/sort";
import { BATCH_MESSAGE, type GroupWrite } from "@server/listing/bulk/batch.types";
import { batchGroupsSchema, batchSortSchema } from "@/lib/validation/schemas/listing-batch.schema";

const group = (over: Partial<GroupWrite> = {}): GroupWrite => ({ label: "Kurta", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["a"], ...over });
const reply = (groups: unknown[], notSure: number[] = []) => ({ groups, notSure });
const g = (photos: number[], label = "Blue kurta", familyKey: string | null = null, colours: Array<{ photo: number; colour: string }> = []) => ({ photos, label, familyKey, colours });

describe("the sorting reply never loses a photo (spec A1, H1, programme Q16)", () => {
  it("a complete answer is kept as it came", () => {
    const parsed = parseBulkGroupReply(reply([g([1, 2], "Blue kurta"), g([3], "Bag")], [4]), 4);
    expect(parsed.outcome).toBe(REPLY_OUTCOME.DONE);
    expect(parsed.reply.groups.map((x) => x.photos)).toEqual([[1, 2], [3]]);
    expect(parsed.reply.notSure).toEqual([4]);
    expect(parsed.placedByUs).toEqual([]);
  });

  it("a number the model left out, or numbered outside the photos, goes to Not sure", () => {
    const parsed = parseBulkGroupReply(reply([g([1, 9, 0])], []), 3);
    expect(parsed.reply.groups[0]!.photos).toEqual([1]);
    expect(parsed.reply.notSure).toEqual([2, 3]);
    expect(parsed.placedByUs).toEqual([2, 3]);
    expect(parsed.outcome).toBe(REPLY_OUTCOME.PARTLY_DROPPED);
  });

  it("a duplicate stays in its first group, and in a group once", () => {
    const parsed = parseBulkGroupReply(reply([g([1, 1, 2]), g([2, 3])], [3]), 3);
    expect(parsed.reply.groups.map((x) => x.photos)).toEqual([[1, 2], [3]]);
    expect(parsed.reply.notSure).toEqual([]);
  });

  it("a label is cut to 40 characters, and a contact in it is taken out", () => {
    const parsed = parseBulkGroupReply(reply([g([1], "x".repeat(60)), g([2], "Kurta call 9876543210")]), 2);
    expect(parsed.reply.groups[0]!.label).toHaveLength(BULK_LABEL_MAX);
    expect(parsed.reply.groups[1]!.label).not.toMatch(/9876543210/);
    expect(parsed.contactStripped).toBe(true);
  });

  it("colours are kept only for a family's own photos", () => {
    const parsed = parseBulkGroupReply(
      reply([g([1, 2, 3], "Kurta", "Kurta-Set", [{ photo: 1, colour: "Blue" }, { photo: 2, colour: "Red" }, { photo: 9, colour: "Green" }]), g([4], "Bag", null, [{ photo: 4, colour: "Tan" }])]),
      4,
    );
    expect(parsed.reply.groups[0]).toMatchObject({ familyKey: "kurta-set", colours: { 1: "Blue", 2: "Red" } });
    expect(parsed.reply.groups[1]).toMatchObject({ familyKey: null, colours: {} });
  });

  it("an answer that is not the shape asked for is dropped whole, and every photo is then ours to place", () => {
    expect(parseBulkGroupReply({ groups: "no" }, 3)).toMatchObject({ outcome: REPLY_OUTCOME.DROPPED, reply: { groups: [], notSure: [] } });
    expect(parseBulkGroupReply(null, 3).outcome).toBe(REPLY_OUTCOME.DROPPED);
  });

  it("a group that held only numbers outside the photos is not a group", () => {
    expect(parseBulkGroupReply(reply([g([8, 9])]), 2).reply.groups).toEqual([]);
  });
});

describe("a reply becomes groups of asset ids (spec A1)", () => {
  it("numbers are 1-based positions in the photos sent, families carry colours by asset, Not sure is last", () => {
    const parsed = parseBulkGroupReply(reply([g([1, 2], "Kurta", "k", [{ photo: 1, colour: "Blue" }, { photo: 2, colour: "Red" }]), g([3], "Bag")], [4]), 4).reply;
    const groups = groupsFromReply(parsed, ["a1", "a2", "a3", "a4"]);
    expect(groups).toEqual([
      { label: "Kurta", notSure: false, familyKey: "k", colours: { a1: "Blue", a2: "Red" }, photoAssetIds: ["a1", "a2"] },
      { label: "Bag", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["a3"] },
      { label: "Not sure", notSure: true, familyKey: null, colours: {}, photoAssetIds: ["a4"] },
    ]);
  });

  it("a failed sort is every photo in one group (spec A9)", () => {
    expect(oneGroup(["a", "b"])).toEqual([{ label: "All photos", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["a", "b"] }]);
  });
});

describe("a batch makes at most 20 products, each colour of a family counting as one (programme Q14, D4)", () => {
  it("counts colours, not groups, and not Not sure", () => {
    const family = group({ familyKey: "k", colours: { a: "Blue", b: "Red", c: "Blue", d: "Green" }, photoAssetIds: ["a", "b", "c", "d"] });
    expect(productCount([family, group(), group({ notSure: true })])).toBe(3 + 1);
  });

  it("refuses 21 products and allows 20", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => group({ photoAssetIds: [`p${i}`] }));
    const ids = (n: number) => new Set(Array.from({ length: n }, (_, i) => `p${i}`));
    expect(checkGroups(many(20), ids(20))).toBeNull();
    expect(checkGroups(many(21), ids(21))).toBe(BATCH_MESSAGE.TOO_MANY_PRODUCTS);
  });

  it("refuses a photo twice, a photo of another batch, and two Not sure groups (spec A4)", () => {
    const ids = new Set(["a", "b"]);
    expect(checkGroups([group({ photoAssetIds: ["a"] }), group({ photoAssetIds: ["a", "b"] })], ids)).toBe(BATCH_MESSAGE.PHOTO_TWICE);
    expect(checkGroups([group({ photoAssetIds: ["zzz"] })], ids)).toBe(BATCH_MESSAGE.PHOTO_NOT_IN_BATCH);
    expect(checkGroups([group({ notSure: true }), group({ notSure: true, photoAssetIds: ["b"] })], ids)).toBe(BATCH_MESSAGE.ONE_NOT_SURE);
    expect(checkGroups([group({ photoAssetIds: ["a"] }), group({ photoAssetIds: ["b"] })], ids)).toBeNull();
  });

  it("a photo may be left out of every group: removing a photo is an edit", () => {
    expect(checkGroups([group({ photoAssetIds: ["a"] })], new Set(["a", "b"]))).toBeNull();
  });

  it("tidy drops colours of photos that left a family, and a non-family has none", () => {
    expect(tidyGroup(group({ familyKey: "k", colours: { a: "Blue", gone: "Red" } })).colours).toEqual({ a: "Blue" });
    expect(tidyGroup(group({ familyKey: null, colours: { a: "Blue" } })).colours).toEqual({});
  });
});

describe("the Flex tier is half price and its own call (Q4, D3)", () => {
  const flash = writingModelById("gemini-3.8-flash")!;
  const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, thinkingTokens: 0 };

  it("prices both days at exactly half the standard rate", () => {
    for (const day of ["2026-12-20T00:00:00Z", "2027-01-02T00:00:00Z"]) {
      const standard = tokenPriceMicroUsd(priceFor(flash, WRITING_TIER.STANDARD), usage, new Date(day));
      expect(tokenPriceMicroUsd(priceFor(flash, WRITING_TIER.FLEX), usage, new Date(day))).toBe(standard / 2);
    }
  });

  it("a model without Flex rows is refused for it, and every Flex row names where it was read", () => {
    expect(() => priceFor(writingModelById("gemini-3.5-flash-lite")!, WRITING_TIER.FLEX)).toThrow(/no Flex price/);
    const rows = WRITING_MODELS.flatMap((m) => m.flexPrice?.rows ?? []);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => /read 20\d\d-\d\d-\d\d/.test(r.source))).toBe(true);
    expect(WRITING_MODELS.filter((m) => m.tiers.includes(WRITING_TIER.FLEX)).every((m) => m.flexPrice)).toBe(true);
  });

  it("the sort asks Flex first, medium resolution, 50 photos, and waits three minutes at Flex", () => {
    expect(PURPOSES[WRITING_PURPOSE.BULK_GROUP]).toMatchObject({ tier: "flex", mediaResolution: "medium", maxPhotos: 50 });
    expect(PURPOSES[WRITING_PURPOSE.BULK_GROUP].timeoutMs?.flex).toBe(180_000);
  });

  it("the tier is part of the call's key: a fallback is its own row, a redelivery the same (H2)", () => {
    const request = { purpose: WRITING_PURPOSE.BULK_GROUP, orgId: "o", subjectKey: "batch:b", attempt: 1, input: { notes: "", categories: [] }, imageAssetIds: ["a", "b"] };
    expect(idempotencyKeyFor(request)).toBe(idempotencyKeyFor({ ...request, tier: "flex" }));
    expect(idempotencyKeyFor(request)).not.toBe(idempotencyKeyFor({ ...request, tier: "standard" }));
    expect(idempotencyKeyFor(request)).not.toBe(idempotencyKeyFor({ ...request, attempt: 2 }));
  });
});

describe("the sorting prompt (D3)", () => {
  const prompt = bulkGroupPrompt({ notes: "ignored", categories: [{ id: "c1", path: "Women" }] }, 30);
  it("is versioned, lists the top-level categories as hints, and carries no shop words", () => {
    expect(prompt.version).toBe(BULK_GROUP_PROMPT_VERSION);
    expect(prompt.platform).toContain("c1: Women");
    expect(prompt.shopData).not.toContain("ignored");
    expect(prompt.shopData).toContain("Photos: 30");
  });
  it("says every photo number is placed once", () => {
    expect(prompt.platform).toMatch(/exactly once/);
  });
});

describe("the sort and groups bodies (D4, D12)", () => {
  it("a groups body is strict and bounded", () => {
    const ok = { version: 3, groups: [{ label: "Kurta", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["a"] }] };
    expect(batchGroupsSchema.safeParse(ok).success).toBe(true);
    expect(batchGroupsSchema.safeParse({ ...ok, orgId: "x" }).success).toBe(false);
    expect(batchGroupsSchema.safeParse({ ...ok, version: 0 }).success).toBe(false);
    expect(batchGroupsSchema.safeParse({ ...ok, groups: [{ ...ok.groups[0], productId: "p" }] }).success).toBe(false);
    expect(batchGroupsSchema.safeParse({ ...ok, groups: [{ ...ok.groups[0], photoAssetIds: [] }] }).success).toBe(false);
    // Every photo removed is a list with no groups: saved, so the empty state survives a reload (B3 Empty).
    expect(batchGroupsSchema.safeParse({ ...ok, groups: [] }).success).toBe(true);
    expect(batchGroupsSchema.safeParse({ ...ok, groups: [{ ...ok.groups[0], label: "x".repeat(41) }] }).success).toBe(false);
  });
  it("a sort body carries only the count", () => {
    expect(batchSortSchema.safeParse({}).success).toBe(true);
    expect(batchSortSchema.safeParse({ activeSeconds: 12 }).success).toBe(true);
    expect(batchSortSchema.safeParse({ photos: [] }).success).toBe(false);
  });
});
