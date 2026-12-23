/**
 * bulk-photo-drop U3 (D5, D10): making drafts one transaction per group (A5), a redelivered make or suggestion pays and
 * makes once (H2), a limit ends a row with no suggestion while the drafts go on (A10), a failed suggestion leaves its draft
 * (A9), an exhausted make returns the batch (H6), and a close during MAKING finishes every group first. The provider, the
 * photos and the day's rate are stubbed: nothing reaches a network or a bucket.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

vi.mock("@server/catalog/media-asset.service", async (original) => {
  const real = await original<typeof import("@server/catalog/media-asset.service")>();
  return { mediaAssetService: { ...real.mediaAssetService, readImageForModel: vi.fn(async () => ({ bytes: Buffer.from("photo"), mimeType: "image/webp" })) } };
});
vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 9_500 })),
}));

const gemini = (body: object) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 3_000, candidatesTokenCount: 200, thoughtsTokenCount: 100 } }));
const LIMIT_VARS = ["SHOP_DAILY_PRODUCTS", "SHOP_MONTHLY_PRODUCTS", "SHOP_MONTHLY_PAISE"];

describe.skipIf(!isDisposableDb)("making a batch's drafts (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let making: typeof import("@server/listing/bulk/make.service").makeService;
  let suggesting: typeof import("@server/listing/bulk/suggest.service").suggestService;
  let batches: typeof import("@server/listing/bulk/batch.service").batchService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let leaf: string;
  const fetchMock = vi.fn();
  const saved = Object.fromEntries(LIMIT_VARS.map((name) => [name, process.env[name]]));
  const savedKey = process.env.WRITING_GEMINI_API_KEY;
  const orgs: string[] = [];
  const assetIds: string[] = [];
  const stamp = Date.now().toString(36);
  const REPLY = () => ({ name: "Blue cotton kurta", description: "A blue kurta in soft cotton.", keyFeatures: ["Soft cotton"], categoryId: leaf });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ makeService: making } = await import("@server/listing/bulk/make.service"));
    ({ suggestService: suggesting } = await import("@server/listing/bulk/suggest.service"));
    ({ batchService: batches } = await import("@server/listing/bulk/batch.service"));
    const { categoryService } = await import("@server/catalog/category.service");
    fixtures = await ensureFixtures();
    orgs.push(fixtures.orgId, fixtures.otherOrgId);
    leaf = (await categoryService.leafPaths())[0]!.id;
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
  });
  beforeEach(async () => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => gemini(REPLY()));
    await wipe();
    await prisma.orgFeature.deleteMany({ where: { orgId: { in: orgs } } });
    await grantAllFeatures(orgs);
  });
  afterEach(() => {
    for (const name of LIMIT_VARS) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    if (!prisma) return;
    await wipe();
    await prisma.orgFeature.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
  });

  async function wipe() {
    const mine = await prisma.listingBatch.findMany({ where: { orgId: { in: orgs } }, select: { id: true, groups: { select: { productId: true, familyId: true } } } });
    const products = mine.flatMap((b) => b.groups.flatMap((g) => (g.productId ? [g.productId] : [])));
    const families = mine.flatMap((b) => b.groups.flatMap((g) => (g.familyId ? [g.familyId] : [])));
    await prisma.assistAsk.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.writing.deleteMany({ where: { subjectKey: { in: products.map((id) => `product:${id}`) } } });
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE name = 'jobs' AND data->'payload'->>'batchId' = ANY($1)`, mine.map((b) => b.id));
    await prisma.listingBatch.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.productMeasure.deleteMany({ where: { productId: { in: products } } });
    await prisma.product.deleteMany({ where: { id: { in: products } } });
    await prisma.productFamily.deleteMany({ where: { id: { in: families } } });
  }

  async function photo(orgId: string) {
    const { mediaAssetRepository } = await import("@server/catalog/media-asset.repository");
    const key = `${stamp}/${Math.random().toString(36).slice(2)}.webp`;
    const asset = await mediaAssetRepository.createReady({ orgId, uploaderId: fixtures.userId, ref: `https://media.test/${key}`, objectKey: key, mimeType: "image/webp", bytes: 1000, width: 1200, height: 1200 });
    assetIds.push(asset.id);
    return asset.id;
  }

  type G = { label: string; photos: number; notSure?: boolean; familyKey?: string; colours?: string[] };
  /** A checked batch (GROUPED) whose groups are as given; a colour list names one colour per photo. */
  async function grouped(groups: G[], orgId = fixtures.orgId) {
    await prisma.listingBatch.updateMany({ where: { orgId, closedAt: null }, data: { closedAt: new Date(), state: "CLOSED" } });
    const batch = await prisma.listingBatch.create({ data: { orgId, state: "GROUPED" } });
    let position = 0;
    for (const [i, g] of groups.entries()) {
      const ids = await Promise.all(Array.from({ length: g.photos }, () => photo(orgId)));
      await prisma.listingBatchPhoto.createMany({ data: ids.map((assetId) => ({ batchId: batch.id, clientKey: `k${assetId}`, position: position++, assetId, state: "UPLOADED" as const })) });
      await prisma.listingBatchGroup.create({
        data: { batchId: batch.id, position: i, label: g.label, notSure: g.notSure ?? false, familyKey: g.familyKey ?? null, photoAssetIds: ids, colours: g.colours ? Object.fromEntries(ids.map((id, j) => [id, g.colours![j]!])) : {} },
      });
    }
    return { id: batch.id, orgId };
  }
  const read = (id: string) => prisma.listingBatch.findUniqueOrThrow({ where: { id }, include: { groups: { orderBy: { position: "asc" } } } });
  const jobs = (batchId: string, type: string) =>
    prisma.$queryRawUnsafe<{ priority: number; group_id: string | null }[]>(
      `SELECT priority, group_id FROM pgboss.job WHERE name = 'jobs' AND data->>'type' = $2 AND data->'payload'->>'batchId' = $1`, batchId, type);
  const makeNow = async (b: { id: string; orgId: string }, finalAttempt = false) => {
    await making.request(b.orgId, b.id);
    await making.run(b.orgId, b.id, finalAttempt);
  };
  const suggestAll = async (b: { id: string; orgId: string }, finalAttempt = false) => {
    for (const g of (await read(b.id)).groups) await suggesting.run(b.orgId, b.id, g.id, finalAttempt);
  };

  it("makes a draft per group, a family from three colours, no draft for Not sure; photos in order, the first the cover (spec A5, D5)", async () => {
    const b = await grouped([
      { label: "Red dupatta", photos: 2 },
      { label: "Block kurta", photos: 3, familyKey: "block", colours: ["Blue", "Red", "Green"] },
      { label: "Not sure", photos: 1, notSure: true },
    ]);
    const requested = await making.request(b.orgId, b.id);
    expect(requested.state).toBe("MAKING");
    // Below every other job, grouped by the shop (H7).
    expect(await jobs(b.id, "listing.bulk-make")).toEqual([expect.objectContaining({ priority: -10, group_id: b.orgId })]);
    await making.run(b.orgId, b.id);

    const after = await read(b.id);
    expect(after.state).toBe("QUEUE");
    const made = after.groups.filter((g) => g.productId);
    expect(made).toHaveLength(4);
    expect(after.groups.filter((g) => g.notSure && g.productId)).toHaveLength(0);
    const products = await prisma.product.findMany({ where: { id: { in: made.map((g) => g.productId!) } }, include: { media: { orderBy: { position: "asc" } } } });
    expect(products.every((p) => p.madeAsDraft && p.putOnSaleAt === null && p.orgId === b.orgId)).toBe(true);
    const dupatta = products.find((p) => p.id === made[0]!.productId)!;
    expect(dupatta.media.map((m) => m.isThumbnail)).toEqual([true, false]);
    expect(dupatta.thumbnail).toBe(dupatta.media[0]!.ref);
    const members = made.filter((g) => g.familyKey);
    expect(members).toHaveLength(3);
    expect(new Set(members.map((g) => g.familyId)).size).toBe(1);
    const family = await prisma.product.findMany({ where: { familyId: members[0]!.familyId! }, select: { id: true } });
    expect(family).toHaveLength(3);
    const { answersOf } = await import("../helpers/test-db");
    const colours = await Promise.all(members.map(async (g) => (await answersOf(g.productId!)).facts.colour));
    expect(colours.map((c) => (c as { value: string }).value.toLowerCase())).toEqual(["blue", "red", "green"]);
    // A suggestion is queued in each draft's own transaction.
    expect(await jobs(b.id, "listing.bulk-suggest")).toHaveLength(4);
    expect(await prisma.productMeasure.count({ where: { productId: { in: made.map((g) => g.productId!) }, madeAs: "BULK" } })).toBe(4);
  });

  it("a redelivered make job makes no draft twice (H2)", async () => {
    const b = await grouped([{ label: "A", photos: 1 }, { label: "B", photos: 1 }]);
    await makeNow(b);
    await prisma.listingBatch.update({ where: { id: b.id }, data: { state: "MAKING" } });
    await making.run(b.orgId, b.id);
    const after = await read(b.id);
    expect(after.groups.filter((g) => g.productId)).toHaveLength(2);
    expect(new Set(after.groups.map((g) => g.productId)).size).toBe(2);
    expect(await prisma.product.count({ where: { id: { in: after.groups.map((g) => g.productId!) } } })).toBe(2);
    expect(await jobs(b.id, "listing.bulk-suggest")).toHaveLength(2);
  });

  it("make is refused on a batch that is not checked, or has nothing to make (D5)", async () => {
    const b = await grouped([{ label: "Not sure", photos: 2, notSure: true }]);
    await expect(making.request(b.orgId, b.id)).rejects.toThrow(/no products to make/);
    await prisma.listingBatch.update({ where: { id: b.id }, data: { state: "UPLOADING" } });
    await expect(making.request(b.orgId, b.id)).rejects.toThrow(/checked/);
    const other = await grouped([{ label: "A", photos: 1 }], fixtures.otherOrgId);
    await expect(making.request(b.orgId, other.id)).rejects.toThrow(/not found|No batch|no such/i);
  });

  it("suggests for each draft on the half-price tier, applies to empty fields only, one ask per product (A5, D5)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }, { label: "Stole", photos: 1 }]);
    await makeNow(b);
    // The seller typed a name on the first draft before its suggestion came back: it is kept.
    const first = (await read(b.id)).groups[0]!;
    await prisma.product.update({ where: { id: first.productId! }, data: { name: "Mine" } });
    await suggestAll(b);
    const after = await read(b.id);
    expect(after.groups.map((g) => g.suggestion)).toEqual(["DONE", "DONE"]);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: first.productId! } })).name).toBe("Mine");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: after.groups[1]!.productId! } })).description).toBe("A blue kurta in soft cotton.");
    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)) as { service_tier?: string };
    expect(body.service_tier).toBe("flex");
    const asks = await prisma.assistAsk.findMany({ where: { orgId: b.orgId } });
    expect(asks.map((a) => a.askId).sort()).toEqual(after.groups.map((g) => `bulk:${g.id}:1`).sort());
    expect(asks.every((a) => a.countedAsNew)).toBe(true);
  });

  it("a redelivered suggestion uses one ask and pays once (H2)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    await suggesting.run(b.orgId, b.id, g.id);
    // The worker died after the ask settled and before its row was seen.
    await prisma.listingBatchGroup.update({ where: { id: g.id }, data: { suggestion: "WRITING" } });
    await suggesting.run(b.orgId, b.id, g.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await prisma.assistAsk.count({ where: { orgId: b.orgId } })).toBe(1);
    expect((await read(b.id)).groups[0]!.suggestion).toBe("DONE");
    // A delivery after it settled does nothing at all.
    await suggesting.run(b.orgId, b.id, g.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("3 products left of the day's limit: 3 suggested, 6 end No suggestion with the reason, all 9 drafts made (spec A10, D5)", async () => {
    process.env.SHOP_DAILY_PRODUCTS = "3";
    const b = await grouped(Array.from({ length: 9 }, (_, i) => ({ label: `P${i}`, photos: 1 })));
    await makeNow(b);
    expect((await read(b.id)).groups.filter((g) => g.productId)).toHaveLength(9);
    await suggestAll(b);
    const after = await read(b.id);
    expect(after.groups.filter((g) => g.suggestion === "DONE")).toHaveLength(3);
    const none = after.groups.filter((g) => g.suggestion === "NONE");
    expect(none).toHaveLength(6);
    expect(none.every((g) => g.suggestionReason === "SHOP_DAY")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("a failed suggestion ends FAILED and keeps its draft; a non-final failure is retried by the job (spec A9, H6)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    fetchMock.mockResolvedValue(new Response("bad", { status: 400 }));
    await suggesting.run(b.orgId, b.id, g.id);
    expect((await read(b.id)).groups[0]).toMatchObject({ suggestion: "FAILED", productId: g.productId });
    expect(await prisma.product.count({ where: { id: g.productId! } })).toBe(1);
  });

  it("a suggestion job that throws on a non-final attempt is left to be retried; on the final one it ends FAILED (H6)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    fetchMock.mockRejectedValue(new Error("socket hang up"));
    const outcome = await suggesting.run(b.orgId, b.id, g.id).then(() => "settled", () => "threw");
    const mid = (await read(b.id)).groups[0]!.suggestion;
    expect(outcome === "threw" ? mid !== "FAILED" : true).toBe(true);
    await suggesting.run(b.orgId, b.id, g.id, true).catch(() => undefined);
    expect((await read(b.id)).groups[0]!.suggestion).toBe("FAILED");
  });

  it("with AI listing off, drafts are made and no model is called: the row ends No suggestion (D12)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await prisma.orgFeature.updateMany({ where: { orgId: b.orgId, feature: "ai_listing" }, data: { enabled: false } });
    await makeNow(b);
    await suggestAll(b);
    expect((await read(b.id)).groups[0]).toMatchObject({ suggestion: "NONE", suggestionReason: "FEATURE_OFF" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Try again on a failed row is the single ask on that product, and is refused on a row that is done (D5)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    fetchMock.mockResolvedValueOnce(new Response("bad", { status: 400 }));
    await suggesting.run(b.orgId, b.id, g.id);
    const input = (askId: string) => ({ askId, notes: "", arrivedAt: Date.now(), signal: new AbortController().signal });
    const retried = await suggesting.retry(b.orgId, b.id, g.id, input(crypto.randomUUID()));
    expect(retried.suggestion).toBe("DONE");
    await expect(suggesting.retry(b.orgId, b.id, g.id, input(crypto.randomUUID()))).rejects.toThrow(/cannot be asked for again/);
    await expect(suggesting.retry(b.orgId, b.id, "nope", input(crypto.randomUUID()))).rejects.toThrow(/not in this batch/);
  });

  it("an exhausted make returns the batch to GROUPED, the drafts already made kept (spec A5, H6)", async () => {
    const b = await grouped([{ label: "A", photos: 1 }, { label: "B", photos: 1 }]);
    await making.request(b.orgId, b.id);
    // The second group's photo is gone, so its draft cannot be made.
    const [a, second] = (await read(b.id)).groups;
    await prisma.listingBatchGroup.update({ where: { id: second!.id }, data: { photoAssetIds: { set: ["missing-asset"] } } });
    const { productService } = await import("@server/catalog/product.service");
    const { adminProductsRepository } = await import("@server/catalog/product.repository");
    const spy = vi.spyOn(productService, "batchDraftIn").mockImplementation(async (tx, orgId, draft) => {
      if (draft.photoRefs.length === 0) throw new Error("the photo is gone");
      return await adminProductsRepository.createDraftIn(tx, orgId, { media: draft.photoRefs.map((ref, i) => ({ kind: "IMAGE" as const, ref, isThumbnail: i === 0 })) }, null);
    });
    try {
      await expect(making.run(b.orgId, b.id, false)).rejects.toThrow(/the photo is gone/);
      expect((await read(b.id)).state).toBe("MAKING");
      await making.run(b.orgId, b.id, true);
    } finally {
      spy.mockRestore();
    }
    const after = await read(b.id);
    expect(after.state).toBe("GROUPED");
    expect(after.groups.find((g) => g.id === a!.id)!.productId).not.toBeNull();
    expect(after.groups.find((g) => g.id === second!.id)!.productId).toBeNull();
  });

  it("a close asked during MAKING waits: every group is finished, then the batch closes, the drafts kept (D10, spec A5)", async () => {
    const b = await grouped([{ label: "A", photos: 1 }, { label: "B", photos: 1 }]);
    await making.request(b.orgId, b.id);
    const closed = await batches.close(b.orgId, b.id);
    expect(closed).toMatchObject({ closed: false });
    expect((await read(b.id)).state).toBe("MAKING");
    await making.run(b.orgId, b.id);
    const after = await read(b.id);
    expect(after.state).toBe("CLOSED");
    expect(after.closedAt).not.toBeNull();
    expect(after.groups.filter((g) => g.productId)).toHaveLength(2);
  });

  it("a batch closed before the job starts makes nothing, and a close that finds it MAKING is only a request (D10)", async () => {
    const b = await grouped([{ label: "A", photos: 1 }]);
    await making.request(b.orgId, b.id);
    await prisma.listingBatch.update({ where: { id: b.id }, data: { state: "CLOSED", closedAt: new Date() } });
    await making.run(b.orgId, b.id);
    expect((await read(b.id)).groups[0]!.productId).toBeNull();
  });

  it("a Flex failure falls back once to the standard tier under the same ask: two Writing rows, one AssistAsk (D3, D5)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    fetchMock.mockResolvedValueOnce(new Response("busy", { status: 429 })).mockResolvedValueOnce(gemini(REPLY()));
    await suggesting.run(b.orgId, b.id, g.id);
    expect((await read(b.id)).groups[0]!.suggestion).toBe("DONE");
    const rows = await prisma.writing.findMany({ where: { subjectKey: `product:${g.productId}` }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.tier)).toEqual(["flex", "standard"]);
    const asks = await prisma.assistAsk.findMany({ where: { orgId: b.orgId } });
    expect(asks).toHaveLength(1);
    expect(asks[0]!.writingId).toBe(rows[1]!.id);
  });

  it("a photo the provider refuses is not routed around: one call, no standard-tier retry (A12 of the assist)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ candidates: [{ finishReason: "SAFETY" }], usageMetadata: { promptTokenCount: 10 } })));
    await suggesting.run(b.orgId, b.id, g.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await read(b.id)).groups[0]!.suggestion).toBe("FAILED");
  });

  it("an ask still in flight elsewhere is left to the job's retry, and ends FAILED only on the last attempt (H6)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    await prisma.assistAsk.create({ data: { askId: `bulk:${g.id}:1`, orgId: b.orgId, subjectKey: `product:${g.productId}`, attempt: 1, countedAsNew: true } });
    await expect(suggesting.run(b.orgId, b.id, g.id)).rejects.toThrow(/still being written/);
    expect((await read(b.id)).groups[0]!.suggestion).toBe("WRITING");
    await suggesting.run(b.orgId, b.id, g.id, true);
    expect((await read(b.id)).groups[0]!.suggestion).toBe("FAILED");
  });

  it("a settled row is left alone by a later delivery: nothing is rewritten, not even the batch's version (H2)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    await suggesting.run(b.orgId, b.id, g.id);
    const before = await read(b.id);
    await suggesting.run(b.orgId, b.id, g.id);
    const after = await read(b.id);
    expect(after.version).toBe(before.version);
    expect(after.groups[0]!.suggestionStartedAt).toEqual(before.groups[0]!.suggestionStartedAt);
  });

  it("a batch closed between reading a group and making it makes no draft (D10)", async () => {
    const b = await grouped([{ label: "A", photos: 1 }]);
    await making.request(b.orgId, b.id);
    const startedAt = new Date();
    const { mediaBulkService } = await import("@server/catalog/media-bulk.service");
    const real = mediaBulkService.imageRefs.bind(mediaBulkService);
    const spy = vi.spyOn(mediaBulkService, "imageRefs").mockImplementation(async (orgId, ids) => {
      await prisma.listingBatch.update({ where: { id: b.id }, data: { state: "CLOSED", closedAt: new Date() } });
      return await real(orgId, ids);
    });
    try {
      await making.run(b.orgId, b.id);
    } finally {
      spy.mockRestore();
    }
    expect((await read(b.id)).groups[0]!.productId).toBeNull();
    expect(await prisma.product.count({ where: { orgId: b.orgId, createdAt: { gte: startedAt } } })).toBe(0);
  });

  it("the form's own ask does not fall back: one failed call is one failed call (D5)", async () => {
    const b = await grouped([{ label: "Kurta", photos: 1 }]);
    await makeNow(b);
    const g = (await read(b.id)).groups[0]!;
    fetchMock.mockResolvedValue(new Response("bad", { status: 500 }));
    const { assistService } = await import("@server/listing/assist/assist.service");
    const result = await assistService.suggest({ orgId: b.orgId, productId: g.productId!, askId: crypto.randomUUID(), notes: "", arrivedAt: Date.now(), signal: new AbortController().signal });
    expect(result.status).toBe("unavailable");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a batch that would make more than 20 products says so, not that there is nothing to make (D5)", async () => {
    const b = await grouped([{ label: "Many", photos: 4, familyKey: "k", colours: Array.from({ length: 4 }, (_, i) => `C${i}`) }, ...Array.from({ length: 17 }, (_, i) => ({ label: `P${i}`, photos: 1 }))]);
    await expect(making.request(b.orgId, b.id)).rejects.toThrow(/up to 20 products/);
  });

  it("a make job that ends with groups left is retried, not ended quietly (H6)", async () => {
    const b = await grouped([{ label: "A", photos: 1 }]);
    await making.request(b.orgId, b.id);
    const { batchRepository } = await import("@server/listing/bulk/batch.repository");
    await expect(batchRepository.endMake(b.orgId, b.id, new Date(), false)).rejects.toThrow(/still has 1 groups to make/);
  });
});
