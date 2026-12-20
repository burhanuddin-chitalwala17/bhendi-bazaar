/**
 * bulk-photo-drop U1 (D1, D6, D10): the one open batch and its create race (A11), photos registered before upload and a
 * duplicate by hash sharing one asset (D2), the queue read and its counts (A5), finishing by a command and never by a
 * read (D1), close (D10), and a shop reaching only its own batch.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { makeDraft } from "../helpers/draft-fixture";

const hash = (c: string) => c.repeat(64).slice(0, 64);

describe.skipIf(!isDisposableDb)("listing batch (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let service: typeof import("@server/listing/bulk/batch.service").batchService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const assetIds: string[] = [];
  const productIds: string[] = [];

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ batchService: service } = await import("@server/listing/bulk/batch.service"));
    fixtures = await ensureFixtures();
  });

  const wipe = async () => {
    await prisma.listingBatch.deleteMany({ where: { orgId: { in: [fixtures.orgId, fixtures.otherOrgId] } } });
  };
  afterAll(async () => {
    if (!prisma) return;
    await wipe();
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  });

  async function asset(): Promise<string> {
    const key = `batch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const row = await prisma.mediaAsset.create({
      data: { orgId: fixtures.orgId, kind: "IMAGE", state: "READY", ref: `https://placehold.co/${key}`, objectKey: `org/${key}`, mimeType: "image/jpeg", source: "UPLOAD" },
    });
    assetIds.push(row.id);
    return row.id;
  }

  /** A group of the batch, made the way U2 and U3 will: straight into the table, for the queue read's tests. */
  async function group(batchId: string, position: number, productId: string | null, suggestion: "WAITING" | "DONE" = "DONE") {
    return prisma.listingBatchGroup.create({ data: { batchId, position, label: `g${position}`, productId, suggestion } });
  }
  /** A product on sale: the database's own minimum needs a name, slug, price, category and photograph. */
  const onSaleFields = () => ({
    putOnSaleAt: new Date(), slug: `batch-${Math.random().toString(36).slice(2, 10)}`, price: 89900, categoryId: fixtures.categoryId,
    thumbnail: "https://placehold.co/1", description: "Cotton", weight: 0.4,
  });
  async function draft(over: Record<string, unknown> = {}) {
    const made = await makeDraft(fixtures.orgId, { name: `batch-${Math.random().toString(36).slice(2, 7)}`, ...over });
    productIds.push(made.id);
    return made.id;
  }

  it("a second create while one is open returns the open batch, and two at once make one (spec A11)", async () => {
    await wipe();
    const first = await service.start(fixtures.orgId);
    expect(first).toMatchObject({ created: true, state: "UPLOADING" });
    const again = await service.start(fixtures.orgId);
    expect(again).toMatchObject({ id: first.id, created: false });

    await wipe();
    const [a, b, c] = await Promise.all([service.start(fixtures.orgId), service.start(fixtures.orgId), service.start(fixtures.orgId)]);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect([a, b, c].filter((x) => x.created)).toHaveLength(1);
    expect(await prisma.listingBatch.count({ where: { orgId: fixtures.orgId } })).toBe(1);
  });

  it("the database refuses a second open batch for a shop, and allows one per shop (D1)", async () => {
    await wipe();
    await prisma.listingBatch.create({ data: { orgId: fixtures.orgId } });
    await expect(prisma.listingBatch.create({ data: { orgId: fixtures.orgId } })).rejects.toThrow(/ListingBatch_one_open_per_org|Unique constraint/);
    await expect(prisma.listingBatch.create({ data: { orgId: fixtures.otherOrgId } })).resolves.toBeTruthy();
    await prisma.listingBatch.updateMany({ where: { orgId: fixtures.orgId }, data: { closedAt: new Date(), state: "CLOSED" } });
    await expect(prisma.listingBatch.create({ data: { orgId: fixtures.orgId } })).resolves.toBeTruthy();
  });

  it("photos are registered before any bytes move, a resume keeps the known ones, and the 51st is refused (spec A2, A3, D2)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    const keys = Array.from({ length: 30 }, (_, i) => ({ clientKey: `k${i}`, contentHash: hash(String(i % 10)) }));
    expect(await service.registerPhotos(fixtures.orgId, id, keys, 30)).toEqual({ photosPicked: 30 });
    // Registering the same list again (a resume) adds nothing.
    expect(await service.registerPhotos(fixtures.orgId, id, keys)).toEqual({ photosPicked: 30 });
    const more = Array.from({ length: 21 }, (_, i) => ({ clientKey: `m${i}` }));
    await expect(service.registerPhotos(fixtures.orgId, id, more)).rejects.toThrow(/up to 50 photos/);
    expect(await prisma.listingBatchPhoto.count({ where: { batchId: id } })).toBe(30);
    const batch = await prisma.listingBatch.findUniqueOrThrow({ where: { id } });
    expect(batch).toMatchObject({ photosPicked: 30, activeSeconds: 30 });
    expect(batch.version).toBeGreaterThan(1);
  });

  it("two identical photos share one asset and both are uploaded with it; another shop's asset is refused (D2, H1)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    await service.registerPhotos(fixtures.orgId, id, [{ clientKey: "a", contentHash: hash("a") }, { clientKey: "b", contentHash: hash("a") }]);
    const shared = await asset();
    await service.reportPhoto(fixtures.orgId, id, "a", { state: "UPLOADED", assetId: shared });
    await service.reportPhoto(fixtures.orgId, id, "b", { state: "UPLOADED", assetId: shared });
    const photos = await prisma.listingBatchPhoto.findMany({ where: { batchId: id }, orderBy: { position: "asc" } });
    expect(photos.map((p) => [p.state, p.assetId])).toEqual([["UPLOADED", shared], ["UPLOADED", shared]]);

    await expect(service.reportPhoto(fixtures.orgId, id, "a", { state: "UPLOADED", assetId: "no-such-asset" })).rejects.toThrow(/not found/);
    const theirs = await prisma.mediaAsset.create({
      data: { orgId: fixtures.otherOrgId, kind: "IMAGE", state: "READY", ref: `https://placehold.co/theirs-${Date.now()}`, objectKey: `org/theirs-${Date.now()}`, source: "UPLOAD" },
    });
    assetIds.push(theirs.id);
    await expect(service.reportPhoto(fixtures.orgId, id, "a", { state: "UPLOADED", assetId: theirs.id })).rejects.toThrow(/not found/);
    await expect(service.reportPhoto(fixtures.orgId, id, "zzz", { state: "FAILED" })).rejects.toThrow(/not in this batch/);
    await service.reportPhoto(fixtures.orgId, id, "b", { state: "FAILED" });
    expect((await prisma.listingBatchPhoto.findFirstOrThrow({ where: { batchId: id, clientKey: "b" } })).assetId).toBeNull();
  });

  it("the read carries each uploaded photo's stored URL while the batch is being uploaded or checked, and none once drafts exist (U5, B1, B3)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    await service.registerPhotos(fixtures.orgId, id, [{ clientKey: "a" }, { clientKey: "b" }]);
    const one = await asset();
    await service.reportPhoto(fixtures.orgId, id, "a", { state: "UPLOADED", assetId: one });
    const read = async () => {
      const reply = await service.current(fixtures.orgId);
      if (!("batch" in reply) || !reply.batch) throw new Error("no batch");
      return reply.batch;
    };
    const early = await read();
    expect(early.photos.map((p) => [p.clientKey, p.ref !== null])).toEqual([["a", true], ["b", false]]);
    expect(early.photos[0]!.ref).toMatch(/^https:\/\/placehold\.co\/batch-/);
    await prisma.listingBatch.update({ where: { id }, data: { state: "QUEUE" } });
    expect((await read()).photos.every((p) => p.ref === null)).toBe(true);
  });

  it("another shop's batch is a 404, never a hint it exists", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    await expect(service.registerPhotos(fixtures.otherOrgId, id, [{ clientKey: "x" }])).rejects.toMatchObject({ status: 404 });
    await expect(service.close(fixtures.otherOrgId, id)).rejects.toMatchObject({ status: 404 });
    expect(await service.current(fixtures.otherOrgId)).toEqual({ batch: null });
  });

  it("the queue read says unchanged for the version held, and reports each row's state with counts equal to them (spec A5, D6)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    const ready = await draft({ name: "ready", price: 89900, weight: 0.4, description: "Cotton", categoryId: fixtures.categoryId, thumbnail: "https://placehold.co/1" });
    const needs = await draft({ name: "needs" });
    const onSale = await draft({ name: "on sale", ...onSaleFields() });
    const gone = await draft();
    await prisma.product.delete({ where: { id: gone } });
    await prisma.productStock.create({ data: { productId: ready, orgAddressId: fixtures.orgAddressId, quantity: 3 } });
    await group(id, 0, ready);
    await group(id, 1, needs);
    await group(id, 2, onSale);
    await group(id, 3, gone);
    await group(id, 4, ready === needs ? null : await draft({ name: "writing" }), "WAITING");
    await prisma.listingBatch.update({ where: { id }, data: { state: "QUEUE", version: { increment: 1 } } });

    const full = await service.current(fixtures.orgId);
    if (!("batch" in full) || full.batch === null) throw new Error("no batch");
    expect(full.batch.rows.map((r) => r.state)).toEqual(["ready", "needs", "onSale", "removed", "waiting"]);
    expect(full.batch.rows[1].missing[0]).toBe("photo");
    expect(full.batch.summary).toEqual({ products: 4, ready: 1, needs: 1, writing: 1, onSale: 1 });
    expect(full.batch.finished).toBe(false);

    expect(await service.current(fixtures.orgId, full.batch.version)).toEqual({ unchanged: true, version: full.batch.version });
    const stale = await service.current(fixtures.orgId, full.batch.version - 1);
    expect("batch" in stale && stale.batch?.id).toBe(id);
  });

  it("a queue whose every product is on sale or removed reports finished, a read changes nothing, and the next command finishes it (D1)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    const sold = await draft({ name: "sold", ...onSaleFields() });
    await group(id, 0, sold);
    await prisma.listingBatch.update({ where: { id }, data: { state: "QUEUE" } });

    const read = await service.current(fixtures.orgId);
    expect("batch" in read && read.batch?.finished).toBe(true);
    await service.current(fixtures.orgId);
    expect((await prisma.listingBatch.findUniqueOrThrow({ where: { id } })).state).toBe("QUEUE");

    const next = await service.start(fixtures.orgId);
    expect(next).toMatchObject({ created: true });
    expect(next.id).not.toBe(id);
    expect(await prisma.listingBatch.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: "FINISHED", closedAt: null });
  });

  it("close: an upload stops, a batch being made records the request and keeps going, a closed one answers success (D10, spec A11)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    expect(await service.close(fixtures.orgId, id)).toEqual({ state: "CLOSED", closed: true, closeRequested: false });
    expect((await prisma.listingBatch.findUniqueOrThrow({ where: { id } })).closedAt).not.toBeNull();
    expect(await service.close(fixtures.orgId, id)).toEqual({ state: "CLOSED", closed: true, closeRequested: false });
    expect(await service.current(fixtures.orgId)).toEqual({ batch: null });
    await expect(service.registerPhotos(fixtures.orgId, id, [{ clientKey: "late" }])).rejects.toThrow(/no longer taking photos/);

    const making = (await service.start(fixtures.orgId)).id;
    await prisma.listingBatch.update({ where: { id: making }, data: { state: "MAKING" } });
    expect(await service.close(fixtures.orgId, making)).toEqual({ state: "MAKING", closed: false, closeRequested: true });
    expect(await prisma.listingBatch.findUniqueOrThrow({ where: { id: making } })).toMatchObject({ state: "MAKING", closedAt: null });
    expect((await prisma.listingBatch.findUniqueOrThrow({ where: { id: making } })).closeRequestedAt).not.toBeNull();
  });

  it("a move happens only from the state the caller read, and a move the machine forbids throws (D1)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    const { batchRepository } = await import("@server/listing/bulk/batch.repository");
    expect(await batchRepository.move(fixtures.orgId, id, "QUEUE", "FINISHED")).toBe(false);
    expect((await prisma.listingBatch.findUniqueOrThrow({ where: { id } })).state).toBe("UPLOADING");
    expect(await batchRepository.move(fixtures.otherOrgId, id, "UPLOADING", "GROUPED")).toBe(false);
    await expect(batchRepository.move(fixtures.orgId, id, "UPLOADING", "FINISHED")).rejects.toThrow(/does not move from UPLOADING to FINISHED/);
    expect(await batchRepository.move(fixtures.orgId, id, "UPLOADING", "GROUPED")).toBe(true);
  });

  it("closing a queue that reports finished finishes it instead (D1)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    await group(id, 0, await draft({ name: "sold", ...onSaleFields() }));
    await prisma.listingBatch.update({ where: { id }, data: { state: "QUEUE" } });
    expect(await service.close(fixtures.orgId, id)).toEqual({ state: "FINISHED", closed: true, closeRequested: false });
    expect(await service.current(fixtures.orgId)).toEqual({ batch: null });
  });

  it("the Drafts marker finds each draft's batch, and only in the shop's own (R14, batchOf)", async () => {
    await wipe();
    const { id } = await service.start(fixtures.orgId);
    const mine = await draft();
    const plain = await draft();
    await group(id, 0, mine);
    const found = await service.batchOf(fixtures.orgId, [mine, plain]);
    expect(found.get(mine)).toMatchObject({ batchId: id, open: true });
    expect(found.has(plain)).toBe(false);
    expect((await service.batchOf(fixtures.otherOrgId, [mine])).size).toBe(0);
    expect(await service.batchOf(fixtures.orgId, [])).toEqual(new Map());
  });

  it("B9's line says how many are left to finish, and that sorting failed (D13)", async () => {
    await wipe();
    expect(await service.line(fixtures.orgId)).toBeNull();
    const { id } = await service.start(fixtures.orgId);
    expect(await service.line(fixtures.orgId)).toMatchObject({ batchId: id, state: "UPLOADING", toFinish: null, sortFailed: false });
    await group(id, 0, await draft());
    await group(id, 1, await draft({ name: "sold", ...onSaleFields() }));
    await prisma.listingBatch.update({ where: { id }, data: { state: "QUEUE", sortFailedReason: "guard" } });
    expect(await service.line(fixtures.orgId)).toMatchObject({ toFinish: 1, sortFailed: true });
  });
});
