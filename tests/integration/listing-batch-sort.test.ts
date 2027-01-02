/**
 * bulk-photo-drop U2 (D3, D4, D12): the sort job claims, calls and writes in three steps (A1, A9), pays once on a redelivery
 * (H2), falls back from Flex once under its own key, and fails safe into one group (H6); "Sort them myself" is free and works
 * with the feature off; group edits are a whole list against a version (A4). The provider, the photos and the day's rate are
 * stubbed: nothing reaches a network or a bucket.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

vi.mock("@server/catalog/media-asset.service", () => ({
  mediaAssetService: {
    readImageForModel: vi.fn(async () => ({ bytes: Buffer.from("photo"), mimeType: "image/webp" })),
    findReadyImage: vi.fn(async () => null),
  },
}));
vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 9_500 })),
}));

const g = (photos: number[], label: string, familyKey: string | null = null, colours: Array<{ photo: number; colour: string }> = []) => ({ photos, label, familyKey, colours });
const gemini = (reply: unknown, status = 200) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 20_000, candidatesTokenCount: 600, thoughtsTokenCount: 100 },
    }),
    { status },
  );

describe.skipIf(!isDisposableDb)("sorting a batch (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let batches: typeof import("@server/listing/bulk/batch.service").batchService;
  let sorting: typeof import("@server/listing/bulk/sort.service").sortService;
  let port: typeof import("@server/content/writing/port").writingPort;
  let makeRequest: typeof import("@server/listing/bulk/make.service").makeService.request;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const fetchMock = vi.fn();
  const savedKey = process.env.WRITING_GEMINI_API_KEY;
  const savedShop = process.env.SHOP_MONTHLY_PAISE;
  const orgs: string[] = [];

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ batchService: batches } = await import("@server/listing/bulk/batch.service"));
    ({ sortService: sorting } = await import("@server/listing/bulk/sort.service"));
    ({ writingPort: port } = await import("@server/content/writing/port"));
    ({ makeService: { request: makeRequest } } = await import("@server/listing/bulk/make.service"));
    fixtures = await ensureFixtures();
    orgs.push(fixtures.orgId, fixtures.otherOrgId);
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
  });
  beforeEach(async () => {
    fetchMock.mockReset();
    delete process.env.SHOP_MONTHLY_PAISE;
    await wipe();
    await prisma.orgFeature.deleteMany({ where: { orgId: { in: orgs } } });
    await grantAllFeatures(orgs);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    if (savedShop === undefined) delete process.env.SHOP_MONTHLY_PAISE;
    else process.env.SHOP_MONTHLY_PAISE = savedShop;
    if (!prisma) return;
    await wipe();
    await prisma.orgFeature.deleteMany({ where: { orgId: { in: orgs } } });
  });

  async function wipe() {
    const mine = (await prisma.listingBatch.findMany({ where: { orgId: { in: orgs } }, select: { id: true } })).map((b) => b.id);
    await prisma.writing.deleteMany({ where: { subjectKey: { in: mine.map((id) => `batch:${id}`) } } });
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE name = 'jobs' AND data->'payload'->>'batchId' = ANY($1)`, mine);
    await prisma.listingBatch.deleteMany({ where: { orgId: { in: orgs } } });
  }

  /** A batch of `n` uploaded photos, ready to sort. `waiting` photos are still on the phone. */
  async function uploaded(n: number, opts: { orgId?: string; waiting?: number } = {}) {
    const orgId = opts.orgId ?? fixtures.orgId;
    // One open batch per shop is a database fact (D1): a test that wants a second closes the first.
    await prisma.listingBatch.updateMany({ where: { orgId, closedAt: null }, data: { closedAt: new Date(), state: "CLOSED" } });
    const batch = await prisma.listingBatch.create({ data: { orgId } });
    const ids = Array.from({ length: n }, (_, i) => `asset-${batch.id}-${i + 1}`);
    await prisma.listingBatchPhoto.createMany({
      data: [
        ...ids.map((assetId, i) => ({ batchId: batch.id, clientKey: `k${i}`, position: i, assetId, state: "UPLOADED" as const })),
        ...Array.from({ length: opts.waiting ?? 0 }, (_, i) => ({ batchId: batch.id, clientKey: `w${i}`, position: n + i, state: "WAITING" as const })),
      ],
    });
    await prisma.listingBatch.update({ where: { id: batch.id }, data: { photosPicked: n + (opts.waiting ?? 0) } });
    return { id: batch.id, assetIds: ids, orgId };
  }
  const queued = async (batchId: string) =>
    prisma.$queryRawUnsafe<{ priority: number; group_id: string | null; retry_limit: number }[]>(
      `SELECT priority, group_id, retry_limit FROM pgboss.job WHERE name = 'jobs' AND data->>'type' = 'listing.bulk-sort' AND data->'payload'->>'batchId' = $1`,
      batchId,
    );
  const state = async (id: string) => prisma.listingBatch.findUniqueOrThrow({ where: { id }, include: { groups: { orderBy: { position: "asc" } } } });
  const writings = async (id: string) => prisma.writing.findMany({ where: { subjectKey: `batch:${id}` }, orderBy: { createdAt: "asc" } });
  async function sortNow(b: { id: string; orgId: string }, finalAttempt = false) {
    await sorting.request(b.orgId, b.id);
    await sorting.run(b.orgId, b.id, finalAttempt);
  }

  it("30 photos of 9 products, two of them in three colours, become 9 groups with two families, a stray in Not sure (spec A1)", async () => {
    const b = await uploaded(30);
    // Photos 1-6: two colour sets of one kurta (3 colours x 2 photos); 7-12: another; 13-27: seven singles (2 each, last 1); 28-29: a bag; 30 unsure.
    const reply = {
      groups: [
        g([1, 2, 3, 4, 5, 6], "Block print kurta", "block-print", [{ photo: 1, colour: "Blue" }, { photo: 3, colour: "Red" }, { photo: 5, colour: "Green" }]),
        g([7, 8, 9, 10, 11, 12], "Cotton kurta set", "cotton-set", [{ photo: 7, colour: "Pink" }, { photo: 9, colour: "White" }, { photo: 11, colour: "Black" }]),
        g([13, 14], "Red dupatta"), g([15, 16], "Silk saree"), g([17, 18], "Palazzo"), g([19, 20], "Anarkali"),
        g([21, 22], "Stole"), g([23, 24], "Lehenga"), g([25, 26, 27], "Shawl"),
        g([28, 29], "Leather bag"),
      ],
      notSure: [30],
    };
    fetchMock.mockResolvedValueOnce(gemini(reply));
    const requested = await sorting.request(b.orgId, b.id);
    expect(requested.state).toBe("SORTING");
    const job = await queued(b.id);
    expect(job).toHaveLength(1);
    // Below every other job, grouped by the shop, retried (D5, H7).
    expect(job[0]).toMatchObject({ priority: -10, group_id: b.orgId, retry_limit: 2 });

    await sorting.run(b.orgId, b.id);
    const after = await state(b.id);
    expect(after.state).toBe("GROUPED");
    expect(after.sortFailedReason).toBeNull();
    expect(after.groups.filter((x) => !x.notSure)).toHaveLength(10);
    expect(after.groups.filter((x) => x.familyKey)).toHaveLength(2);
    const family = after.groups[0]!;
    expect(family.photoAssetIds).toEqual(b.assetIds.slice(0, 6));
    expect(family.colours).toEqual({ [b.assetIds[0]!]: "Blue", [b.assetIds[2]!]: "Red", [b.assetIds[4]!]: "Green" });
    const unsure = after.groups.at(-1)!;
    expect(unsure).toMatchObject({ notSure: true, photoAssetIds: [b.assetIds[29]] });
    // Flex, numbered photos, medium resolution; counted in money, not products.
    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)) as { service_tier?: string; contents: Array<{ parts: Array<{ text?: string }> }> };
    expect(body.service_tier).toBe("flex");
    expect(body.contents[0]!.parts.filter((p) => /^Photo \d+$/.test(p.text ?? ""))).toHaveLength(30);
    const [row] = await writings(b.id);
    expect(row).toMatchObject({ purpose: "bulk_group", tier: "flex", state: "DONE", attempt: 1 });
  });

  it("a photo the model forgot is placed in Not sure, never dropped (spec A1, programme Q16)", async () => {
    const b = await uploaded(4);
    fetchMock.mockResolvedValueOnce(gemini({ groups: [g([1, 2], "Kurta")], notSure: [] }));
    await sortNow(b);
    const after = await state(b.id);
    expect(after.groups.flatMap((x) => x.photoAssetIds).sort()).toEqual([...b.assetIds].sort());
    expect(after.groups.at(-1)).toMatchObject({ notSure: true, photoAssetIds: [b.assetIds[2], b.assetIds[3]] });
  });

  it("when sorting fails, every photo is in one group, the batch is GROUPED, and one more try is allowed, once (spec A9, R11)", async () => {
    const b = await uploaded(3);
    // Flex and then the standard tier both answer badly.
    fetchMock.mockResolvedValueOnce(new Response("bad", { status: 400 })).mockResolvedValueOnce(new Response("bad", { status: 400 }));
    await sortNow(b);
    let after = await state(b.id);
    expect(after).toMatchObject({ state: "GROUPED", sortFailedReason: "SERVICE", sortAttempts: 1 });
    expect(after.groups).toHaveLength(1);
    expect(after.groups[0]!.photoAssetIds).toEqual(b.assetIds);

    // Try sorting again: one more call, counted.
    fetchMock.mockResolvedValueOnce(gemini({ groups: [g([1], "A"), g([2, 3], "B")], notSure: [] }));
    await sortNow(b);
    after = await state(b.id);
    expect(after).toMatchObject({ state: "GROUPED", sortFailedReason: null, sortAttempts: 2 });
    expect(after.groups).toHaveLength(2);

    // A third is refused: sorting by hand from here.
    await expect(sorting.request(b.orgId, b.id)).rejects.toThrow(/cannot be sorted|tried twice/);
    expect((await writings(b.id)).map((w) => w.attempt)).toEqual([1, 1, 2]);
  });

  it("a sort that failed twice cannot be tried a third time (D3)", async () => {
    const b = await uploaded(2);
    fetchMock.mockResolvedValue(new Response("bad", { status: 400 }));
    await sortNow(b);
    await sortNow(b);
    expect((await state(b.id)).sortAttempts).toBe(2);
    await expect(sorting.request(b.orgId, b.id)).rejects.toThrow(/Sorting was tried twice/);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("a reply with no group at all is a failed sort, not a paid-for Not sure pile (spec A9)", async () => {
    const b = await uploaded(2);
    fetchMock.mockResolvedValueOnce(gemini({ groups: [], notSure: [] }));
    await sortNow(b);
    expect(await state(b.id)).toMatchObject({ sortFailedReason: "UNUSABLE" });
  });

  it("a Flex 400 falls back to standard too, and edits by hand end the retry offer (D3)", async () => {
    const b = await uploaded(2);
    fetchMock.mockResolvedValueOnce(new Response("bad field", { status: 400 }));
    fetchMock.mockResolvedValueOnce(gemini({ groups: [g([1, 2], "Kurta")], notSure: [] }));
    await sortNow(b);
    expect((await writings(b.id)).map((r) => r.tier)).toEqual(["flex", "standard"]);

    const c = await uploaded(2);
    fetchMock.mockResolvedValue(new Response("bad", { status: 400 }));
    await sortNow(c);
    const failed = await state(c.id);
    expect(failed.sortFailedReason).toBe("SERVICE");
    await sorting.replaceGroups(c.orgId, c.id, failed.version, [{ label: "Mine", notSure: false, familyKey: null, colours: {}, photoAssetIds: c.assetIds }]);
    expect((await state(c.id)).sortFailedReason).toBeNull();
    await expect(sorting.request(c.orgId, c.id)).rejects.toThrow(/cannot be sorted/);
  });

  it("every photo removed saves as no groups, and Make drafts then refuses to make nothing (B3 Empty)", async () => {
    const b = await uploaded(2);
    fetchMock.mockResolvedValueOnce(gemini({ groups: [g([1, 2], "Kurta")], notSure: [] }));
    await sortNow(b);
    const grouped = await state(b.id);
    const saved = await sorting.replaceGroups(b.orgId, b.id, grouped.version, []);
    expect(saved.groups).toEqual([]);
    expect((await state(b.id)).groups).toHaveLength(0);
    await expect(makeRequest(b.orgId, b.id)).rejects.toThrow(/no products to make/);
  });

  it("an unusable reply is one group, not an empty batch (spec A9)", async () => {
    const b = await uploaded(2);
    fetchMock.mockResolvedValueOnce(gemini({ nonsense: true }));
    await sortNow(b);
    const after = await state(b.id);
    expect(after.sortFailedReason).toBe("UNUSABLE");
    expect(after.groups).toHaveLength(1);
  });

  it("a redelivered sort job pays once: the settled call replays (H2)", async () => {
    const b = await uploaded(3);
    fetchMock.mockResolvedValue(gemini({ groups: [g([1, 2, 3], "Kurta")], notSure: [] }));
    await sortNow(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // The worker died after the call and before its write was seen: the batch reads SORTING again, same attempt.
    await prisma.listingBatchGroup.deleteMany({ where: { batchId: b.id } });
    await prisma.listingBatch.update({ where: { id: b.id }, data: { state: "SORTING" } });
    await sorting.run(b.orgId, b.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await writings(b.id))).toHaveLength(1);
    expect((await state(b.id)).groups).toHaveLength(1);
  });

  it("a job that finds no SORTING batch does nothing: after Sort them myself, a close, or a second delivery (D3)", async () => {
    const b = await uploaded(2);
    await sorting.run(b.orgId, b.id);
    expect((await state(b.id)).state).toBe("UPLOADING");
    await sorting.request(b.orgId, b.id);
    await sorting.sortMyself(b.orgId, b.id);
    await sorting.run(b.orgId, b.id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await state(b.id)).groups).toHaveLength(1);
  });

  it("a batch closed while the call was out is left closed, and nothing is written (D3)", async () => {
    const b = await uploaded(2);
    fetchMock.mockImplementationOnce(async () => {
      await batches.close(b.orgId, b.id);
      return gemini({ groups: [g([1, 2], "Kurta")], notSure: [] });
    });
    await sortNow(b);
    const after = await state(b.id);
    expect(after.state).toBe("CLOSED");
    expect(after.groups).toHaveLength(0);
  });

  it("a hung Flex call falls back once to the standard tier: two Writing rows, one batch outcome (D3, Q4)", async () => {
    const b = await uploaded(3);
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("timed out"), { name: "TimeoutError" }));
    fetchMock.mockResolvedValueOnce(gemini({ groups: [g([1, 2, 3], "Kurta")], notSure: [] }));
    await sortNow(b);
    const rows = await writings(b.id);
    expect(rows.map((r) => [r.tier, r.state])).toEqual([["flex", "UNKNOWN"], ["standard", "DONE"]]);
    // The unanswered Flex call keeps its worst case as its cost, so both count against the shop.
    expect(rows[0]!.costPaise).toBeNull();
    expect(rows[0]!.reservedPaise).toBeGreaterThan(0);
    expect(rows[0]!.idempotencyKey).not.toBe(rows[1]!.idempotencyKey);
    const body = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body)) as { service_tier?: string };
    expect(body.service_tier).toBeUndefined();
    expect(await state(b.id)).toMatchObject({ state: "GROUPED", sortFailedReason: null });
  });

  it("a Flex 503 also falls back, and a refusal is never routed around (D3)", async () => {
    const b = await uploaded(2);
    fetchMock.mockResolvedValueOnce(new Response("busy", { status: 503 }));
    fetchMock.mockResolvedValueOnce(gemini({ groups: [g([1, 2], "Kurta")], notSure: [] }));
    await sortNow(b);
    expect((await writings(b.id)).map((r) => r.tier)).toEqual(["flex", "standard"]);

    const c = await uploaded(2);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ finishReason: "SAFETY" }], usageMetadata: { promptTokenCount: 100 } })));
    await sortNow(c);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((await state(c.id)).sortFailedReason).toBe("SERVICE");
  });

  it("when the guard refuses the fallback, the batch takes the failure path in one group (D3)", async () => {
    const b = await uploaded(3);
    const probe = await port.prepare({ purpose: "bulk_group", orgId: b.orgId, subjectKey: "probe", attempt: 1, input: { notes: "", categories: [] }, imageAssetIds: b.assetIds, tier: "flex" });
    // Room for the Flex reservation, and not for the standard one on top of it — on top of whatever the shop
    // already spent this month, which a shared dev database may hold.
    const { writingRepository } = await import("@server/content/writing.repository");
    const { istMonthWindow } = await import("@server/shared/ist-windows");
    const { shop: already } = await writingRepository.spendPaise(istMonthWindow(new Date()), b.orgId);
    process.env.SHOP_MONTHLY_PAISE = String(already + probe.reservedPaise * 2);
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("timed out"), { name: "TimeoutError" }));
    await sortNow(b);
    const after = await state(b.id);
    expect(after).toMatchObject({ state: "GROUPED", sortFailedReason: "PAUSED:SHOP_MONEY" });
    expect(after.groups).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await writings(b.id)).map((r) => r.tier)).toEqual(["flex"]);
  });

  it("a guard refusal on the first call is a paused sort in one group, with nothing called (spec A9, R12)", async () => {
    const b = await uploaded(2);
    process.env.SHOP_MONTHLY_PAISE = "1";
    await sortNow(b);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await state(b.id)).toMatchObject({ state: "GROUPED", sortFailedReason: "PAUSED:SHOP_MONEY" });
  });

  it("the job's final attempt exhausted still ends in one group: no batch stays SORTING (H6)", async () => {
    const b = await uploaded(2);
    const { rateFor } = await import("@server/content/generation/exchange-rate");
    vi.mocked(rateFor).mockRejectedValueOnce(new Error("rates table unavailable"));
    await sorting.request(b.orgId, b.id);
    await expect(sorting.run(b.orgId, b.id, false)).rejects.toThrow(/rates table/);
    expect((await state(b.id)).state).toBe("SORTING");
    vi.mocked(rateFor).mockRejectedValueOnce(new Error("rates table unavailable"));
    await sorting.run(b.orgId, b.id, true);
    expect(await state(b.id)).toMatchObject({ state: "GROUPED", sortFailedReason: "EXHAUSTED" });
  });

  it("with AI listing switched off after the job was queued, it ends as one group without a call (D12)", async () => {
    const b = await uploaded(2);
    await sorting.request(b.orgId, b.id);
    await prisma.orgFeature.deleteMany({ where: { orgId: b.orgId } });
    await sorting.run(b.orgId, b.id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await state(b.id)).toMatchObject({ state: "GROUPED", sortFailedReason: "FEATURE_OFF" });
  });

  it("Sort them myself is free: one group, with the feature off, from a batch still waiting on the worker (D3, D12)", async () => {
    const b = await uploaded(3);
    await prisma.orgFeature.deleteMany({ where: { orgId: b.orgId } });
    const out = await sorting.sortMyself(b.orgId, b.id);
    expect(out.state).toBe("GROUPED");
    const after = await state(b.id);
    expect(after.groups).toHaveLength(1);
    expect(after.groups[0]!.photoAssetIds).toEqual(b.assetIds);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await writings(b.id)).toHaveLength(0);

    // Waiting on a worker that never came: the same.
    const c = await uploaded(2);
    await sorting.request(c.orgId, c.id);
    await prisma.listingBatch.update({ where: { id: c.id }, data: { sortRequestedAt: new Date(Date.now() - 31 * 60_000) } });
    expect((await sorting.sortMyself(c.orgId, c.id)).state).toBe("GROUPED");
    expect((await state(c.id)).groups).toHaveLength(1);
  });

  it("a sort waits for the photos still uploading, and for at least one uploaded (D2)", async () => {
    const waiting = await uploaded(2, { waiting: 1 });
    await expect(sorting.request(waiting.orgId, waiting.id)).rejects.toThrow(/still uploading/);
    await expect(sorting.sortMyself(waiting.orgId, waiting.id)).rejects.toThrow(/still uploading/);
    const none = await uploaded(0);
    await expect(sorting.request(none.orgId, none.id)).rejects.toThrow(/no uploaded photos/);
    expect(await queued(waiting.id)).toHaveLength(0);
  });

  it("a second tap on a batch already sorting queues no second job (D3)", async () => {
    const b = await uploaded(2);
    await sorting.request(b.orgId, b.id);
    await sorting.request(b.orgId, b.id);
    expect(await queued(b.id)).toHaveLength(1);
    expect((await state(b.id)).sortAttempts).toBe(1);
  });

  it("another shop's batch is a 404 for every sort command", async () => {
    const b = await uploaded(2);
    await expect(sorting.request(fixtures.otherOrgId, b.id)).rejects.toMatchObject({ status: 404 });
    await expect(sorting.sortMyself(fixtures.otherOrgId, b.id)).rejects.toMatchObject({ status: 404 });
    await expect(sorting.replaceGroups(fixtures.otherOrgId, b.id, 1, [], undefined)).rejects.toMatchObject({ status: 404 });
    expect((await state(b.id)).state).toBe("UPLOADING");
  });

  describe("group edits (spec A4, D4)", () => {
    const edit = (assetIds: string[][], over: Partial<{ notSure: boolean; familyKey: string | null }> = {}) =>
      assetIds.map((ids, i) => ({ label: `G${i + 1}`, notSure: false, familyKey: null, colours: {}, photoAssetIds: ids, ...over }));

    async function grouped() {
      const b = await uploaded(4);
      fetchMock.mockResolvedValueOnce(gemini({ groups: [g([1, 2], "A"), g([3, 4], "B")], notSure: [] }));
      await sortNow(b);
      return { ...b, version: (await state(b.id)).version };
    }

    it("moving a photo, joining two groups and removing one are saved together, and the version moves (spec A4)", async () => {
      const b = await grouped();
      const moved = await sorting.replaceGroups(b.orgId, b.id, b.version, edit([[b.assetIds[0]!], [b.assetIds[1]!, b.assetIds[2]!, b.assetIds[3]!]]));
      expect(moved.version).toBeGreaterThan(b.version);
      expect(moved.groups.map((x) => x.photoAssetIds)).toEqual([[b.assetIds[0]], [b.assetIds[1], b.assetIds[2], b.assetIds[3]]]);

      const joined = await sorting.replaceGroups(b.orgId, b.id, moved.version, edit([b.assetIds]));
      expect(joined.groups).toHaveLength(1);
      // Remove a photo and a group: a photo left in no group is gone from the batch's groups, not from the library.
      const removed = await sorting.replaceGroups(b.orgId, b.id, joined.version, edit([[b.assetIds[0]!, b.assetIds[1]!]]));
      expect((await state(b.id)).groups.flatMap((x) => x.photoAssetIds)).toEqual([b.assetIds[0], b.assetIds[1]]);
      expect(removed.version).toBeGreaterThan(joined.version);
      expect((await state(b.id)).version).toBe(removed.version);
    });

    it("a list made from a stale version is refused, and nothing is written", async () => {
      const b = await grouped();
      await sorting.replaceGroups(b.orgId, b.id, b.version, edit([b.assetIds]));
      await expect(sorting.replaceGroups(b.orgId, b.id, b.version, edit([[b.assetIds[0]!]]))).rejects.toThrow(/changed on another device/);
      expect((await state(b.id)).groups).toHaveLength(1);
      expect((await state(b.id)).groups[0]!.photoAssetIds).toEqual(b.assetIds);
    });

    it("refuses a photo twice, a photo of another batch, 21 products, and more than one Not sure (D4)", async () => {
      const b = await grouped();
      await expect(sorting.replaceGroups(b.orgId, b.id, b.version, edit([[b.assetIds[0]!], [b.assetIds[0]!]]))).rejects.toThrow(/only one group/);
      await expect(sorting.replaceGroups(b.orgId, b.id, b.version, edit([["asset-not-mine"]]))).rejects.toThrow(/not in this batch/);
      await expect(sorting.replaceGroups(b.orgId, b.id, (await state(b.id)).version, [...edit([[b.assetIds[0]!]], { notSure: true }), ...edit([[b.assetIds[1]!]], { notSure: true })])).rejects.toThrow(/one Not sure/);
      const many = await uploaded(21);
      await sorting.sortMyself(many.orgId, many.id);
      const v = (await state(many.id)).version;
      await expect(sorting.replaceGroups(many.orgId, many.id, v, edit(many.assetIds.map((a) => [a])))).rejects.toThrow(/up to 20 products/);
      expect((await sorting.replaceGroups(many.orgId, many.id, v, edit(many.assetIds.slice(0, 20).map((a) => [a])))).groups).toHaveLength(20);
    });

    it("a family counts each colour as a product, so a family of 21 colours is refused (programme Q14)", async () => {
      const b = await uploaded(21);
      await sorting.sortMyself(b.orgId, b.id);
      const colours = Object.fromEntries(b.assetIds.map((a, i) => [a, `Colour ${i}`]));
      const v = (await state(b.id)).version;
      await expect(sorting.replaceGroups(b.orgId, b.id, v, [{ label: "Set", notSure: false, familyKey: "set", colours, photoAssetIds: b.assetIds }])).rejects.toThrow(/up to 20 products/);
    });

    it("only a GROUPED batch takes edits: not while uploading or sorting, not once drafts are made (D4)", async () => {
      const up = await uploaded(2);
      await expect(sorting.replaceGroups(up.orgId, up.id, 1, edit([up.assetIds]))).rejects.toThrow(/before the drafts are made/);
      await sorting.request(up.orgId, up.id);
      await expect(sorting.replaceGroups(up.orgId, up.id, 1, edit([up.assetIds]))).rejects.toThrow(/before the drafts are made/);

      const b = await grouped();
      await prisma.listingBatchGroup.updateMany({ where: { batchId: b.id }, data: { productId: "p1" } });
      await expect(sorting.replaceGroups(b.orgId, b.id, b.version, edit([b.assetIds]))).rejects.toThrow(/groups are fixed/);
      await prisma.listingBatch.update({ where: { id: b.id }, data: { state: "MAKING" } });
      await expect(sorting.replaceGroups(b.orgId, b.id, b.version, edit([b.assetIds]))).rejects.toThrow(/groups are fixed/);
    });

    it("a closed batch takes no edits", async () => {
      const b = await grouped();
      await batches.close(b.orgId, b.id);
      await expect(sorting.replaceGroups(b.orgId, b.id, b.version, edit([b.assetIds]))).rejects.toThrow(/closed|cannot be sorted/);
    });
  });
});
