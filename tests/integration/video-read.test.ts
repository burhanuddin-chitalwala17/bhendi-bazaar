/**
 * video-input U1 against the real schema, the private store and the day's rate stubbed: create counts one product and reserves
 * before any upload (A9, Q14), a seen askId is the same read, one read at a time (H9), parts resume and a lifecycle-aborted upload
 * starts again (A2), `uploaded` refuses over 200 MB and releases (H7), Cancel releases and loses to a racing `uploaded` (D3), a
 * read of another shop is not found (H1), the feature switched off after create still lets the video through, and the admin twins.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

const adminId = vi.fn(async () => "admin-user");
vi.mock("@/lib/admin-auth", () => ({ requirePlatformAdminId: () => adminId(), requirePlatformAdmin: () => adminId() }));

/** An in-memory multipart store: uploads by id, each with its parts. */
const store = {
  uploads: new Map<string, Map<number, number>>(),
  next: 0,
  gone: new Set<string>(),
  deleted: [] as string[],
  aborted: [] as string[],
  completed: [] as string[],
};
vi.mock("@server/content/private-media/private-object-store", async () => {
  class UploadGone extends Error {}
  class UploadRejected extends Error {}
  return {
    UploadGone,
    UploadRejected,
    startParts: vi.fn(async () => {
      // Slow enough that two calls starting together both begin one before either keeps its id.
      await new Promise((resolve) => setTimeout(resolve, 30));
      const id = `UP-${++store.next}`;
      store.uploads.set(id, new Map());
      return id;
    }),
    presignPart: vi.fn(async (key: string, uploadId: string, n: number) => `https://private.test/${key}?uploadId=${uploadId}&partNumber=${n}`),
    presignGet: vi.fn(async (key: string) => `https://private.test/${key}?get`),
    listParts: vi.fn(async (_key: string, uploadId: string) => {
      const parts = store.uploads.get(uploadId);
      if (!parts || store.gone.has(uploadId)) throw new UploadGone();
      return [...parts.entries()].sort(([a], [b]) => a - b).map(([partNumber, size]) => ({ partNumber, size, etag: `"e${partNumber}"` }));
    }),
    completeParts: vi.fn(async (_key: string, uploadId: string) => void store.completed.push(uploadId)),
    abortParts: vi.fn(async (_key: string, uploadId: string) => void store.aborted.push(uploadId)),
    deleteObject: vi.fn(async (key: string) => void store.deleted.push(key)),
    headObject: vi.fn(),
    readObject: vi.fn(),
    presignPut: vi.fn(),
  };
});
vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 8_600 })),
}));

const MB = 1024 * 1024;
const LIMIT_VARS = ["AI_LISTING_ENABLED", "SHOP_MONTHLY_PAISE", "SHOP_DAILY_PRODUCTS"];

describe.skipIf(!isDisposableDb)("a video read's server half (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let ask: typeof import("@server/listing/assist/video-ask.service").videoAskService;
  let video: typeof import("@server/content/video/video-read.service").videoReadService;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const saved = Object.fromEntries(LIMIT_VARS.map((name) => [name, process.env[name]]));
  const productIds: string[] = [];
  const stamp = Date.now().toString(36);
  let counter = 0;

  const caller = (productId: string, over: Partial<{ orgId: string; userId: string }> = {}) => ({ orgId: fixtures.orgId, userId: fixtures.userId, productId, ...over });
  const body = (over: Record<string, unknown> = {}) => ({ askId: crypto.randomUUID(), mime: "video/mp4", durationMs: 42_000, bytes: 20 * MB, showToBuyers: false, ...over });
  async function product() {
    const made = await products.createDraft(fixtures.orgId, { name: `video-${stamp}-${++counter}` } as never, { userId: fixtures.userId, team: false });
    productIds.push(made.id);
    return made.id;
  }
  const row = (id: string) => prisma.videoRead.findUniqueOrThrow({ where: { id } });
  const ledger = (id: string) => prisma.writing.findFirstOrThrow({ where: { subjectKey: `video:${id}` } });
  const jobs = async (readId: string) =>
    prisma.$queryRawUnsafe<{ priority: number; group_id: string | null }[]>(`SELECT priority, group_id FROM pgboss.job WHERE name = 'jobs' AND data->>'type' = 'content.video-read' AND data->'payload'->>'readId' = $1`, readId);
  const refusedWith = async (promise: Promise<unknown>) => {
    const error = (await promise.then(() => null, (e: unknown) => e)) as { status?: number; details?: Array<{ path: string; message: string }> } | null;
    expect(error).not.toBeNull();
    return error!;
  };
  /** The device sends parts: the part sizes the store now holds for this read's upload. */
  async function sent(readId: string, sizes: number[]) {
    const { uploadId } = await row(readId);
    expect(uploadId).not.toBeNull();
    sizes.forEach((size, i) => store.uploads.get(uploadId!)!.set(i + 1, size));
  }
  /** The most bytes of an upload of `bytes`: 8 MB parts, the last one shorter. */
  const partsOf = (bytes: number) => Array.from({ length: Math.ceil(bytes / (8 * MB)) }, (_, i) => Math.min(8 * MB, bytes - i * 8 * MB));
  const day = () => prisma.assistAsk.count({ where: { orgId: fixtures.orgId, countedAsNew: true, askedAt: { gte: new Date(Date.now() - 60_000) } } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ videoAskService: ask } = await import("@server/listing/assist/video-ask.service"));
    ({ videoReadService: video } = await import("@server/content/video/video-read.service"));
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    fixtures = await ensureFixtures();
    await grantAllFeatures([fixtures.orgId, fixtures.otherOrgId]);
  });
  beforeEach(() => {
    store.uploads.clear();
    store.gone.clear();
    store.deleted.length = 0;
    store.aborted.length = 0;
    store.completed.length = 0;
  });
  afterEach(() => {
    for (const name of LIMIT_VARS) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });
  afterAll(async () => {
    if (!prisma) return;
    const reads = await prisma.videoRead.findMany({ where: { productId: { in: productIds } }, select: { id: true } });
    const ids = reads.map((r) => r.id);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE name = 'jobs' AND data->'payload'->>'readId' = ANY($1)`, ids);
    await prisma.writing.deleteMany({ where: { subjectKey: { in: ids.map((id) => `video:${id}`) } } });
    await prisma.assistAsk.deleteMany({ where: { subjectKey: { in: productIds.map((id) => `product:${id}`) } } });
    await prisma.videoRead.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  });

  it("create counts the product, reserves the worst case before any upload, begins the parts and makes no media asset (spec A9, A7; Q14, D1, D8)", async () => {
    const p = await product();
    const assetsBefore = await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId } });
    const made = await ask.create(caller(p), body());
    expect(made).toMatchObject({ state: "WAITING_UPLOAD", partBytes: 8 * MB, partCount: 3, maxBytes: 200 * MB });
    expect(await row(made.readId)).toMatchObject({ state: "WAITING_UPLOAD", orgId: fixtures.orgId, userId: fixtures.userId, productId: p, mime: "video/mp4", attempt: 1, showToBuyers: false });
    expect((await row(made.readId)).uploadId).toMatch(/^UP-/);
    const reserved = await ledger(made.readId);
    expect(reserved).toMatchObject({ state: "RESERVED", purpose: "video_read", tier: "flex", orgId: fixtures.orgId });
    expect(reserved.reservedPaise).toBeGreaterThan(300);
    const counted = await prisma.assistAsk.findFirstOrThrow({ where: { subjectKey: `product:${p}` } });
    expect(counted).toMatchObject({ countedAsNew: true, refusedFor: null, orgId: fixtures.orgId });
    expect(await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId } })).toBe(assetsBefore);
  });

  it("a seen askId is the same read: nothing is counted or reserved again (D3)", async () => {
    const p = await product();
    const input = body();
    const first = await ask.create(caller(p), input);
    const again = await ask.create(caller(p), input);
    expect(again.readId).toBe(first.readId);
    expect(await prisma.videoRead.count({ where: { productId: p } })).toBe(1);
    expect(await prisma.writing.count({ where: { subjectKey: `video:${first.readId}` } })).toBe(1);
    expect(await prisma.assistAsk.count({ where: { subjectKey: `product:${p}` } })).toBe(1);
  });

  it("two taps with one askId at once are one read, not a conflict (D3)", async () => {
    const p = await product();
    const input = body();
    const [a, b] = await Promise.all([ask.create(caller(p), input), ask.create(caller(p), input)]);
    expect(a.readId).toBe(b.readId);
    expect(await prisma.videoRead.count({ where: { productId: p } })).toBe(1);
  });

  it("an askId spent by a cancelled read is refused plainly, not charged again (D3)", async () => {
    const p = await product();
    const input = body();
    const first = await ask.create(caller(p), input);
    await video.cancel(caller(p), first.readId);
    const again = await refusedWith(ask.create(caller(p), input));
    expect(again.status).toBe(409);
    expect(await prisma.videoRead.count({ where: { productId: p } })).toBe(0);
  });

  it("a completed upload whose queueing failed is queued by the retry, not re-sent (D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    const { headObject } = await import("@server/content/private-media/private-object-store");
    // The first call completed the upload and died before queueing: the store no longer lists it, but holds the object.
    store.gone.add((await row(readId)).uploadId!);
    vi.mocked(headObject).mockResolvedValueOnce({ contentLength: 20 * MB, contentType: "video/mp4" });
    expect((await video.uploaded(caller(p), readId)).state).toBe("QUEUED");
    expect(await jobs(readId)).toHaveLength(1);
  });

  it("a second create while a read is in progress is refused, and Cancel frees the product (H9, D1)", async () => {
    const p = await product();
    const first = await ask.create(caller(p), body());
    const second = await refusedWith(ask.create(caller(p), body()));
    expect(second.status).toBe(409);
    await video.cancel(caller(p), first.readId);
    expect((await ask.create(caller(p), body())).readId).not.toBe(first.readId);
  });

  it("create is refused, before any link or row, when the platform switch is off, the shop's money is spent or the day's count is used (spec A9; Q14)", async () => {
    const p = await product();
    process.env.AI_LISTING_ENABLED = "false";
    const off = await refusedWith(ask.create(caller(p), body()));
    expect(off.status).toBe(429);
    expect(off.details?.[0]).toMatchObject({ message: "PLATFORM_OFF" });
    delete process.env.AI_LISTING_ENABLED;
    process.env.SHOP_MONTHLY_PAISE = "1";
    expect((await refusedWith(ask.create(caller(p), body()))).details?.[0]).toMatchObject({ message: "SHOP_MONEY" });
    delete process.env.SHOP_MONTHLY_PAISE;
    process.env.SHOP_DAILY_PRODUCTS = String((await day()) + 0);
    expect((await refusedWith(ask.create(caller(p), body()))).details?.[0]).toMatchObject({ message: "SHOP_DAY" });
    expect(await prisma.videoRead.count({ where: { productId: p } })).toBe(0);
    expect(store.uploads.size).toBe(0);
  });

  it("create is refused for a shop without the AI listing feature, and another shop's product reads as not found (A9; H1)", async () => {
    const p = await product();
    expect((await refusedWith(ask.create(caller(p, { orgId: fixtures.otherOrgId }), body()))).status).toBe(404);
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
    try {
      const refused = await refusedWith(ask.create(caller(p), body()));
      expect(refused.status).toBe(429);
      expect(refused.details?.[0]).toMatchObject({ message: "FEATURE_OFF" });
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId }, data: { enabled: true } });
    }
    expect(await prisma.videoRead.count({ where: { productId: p } })).toBe(0);
  });

  it("a video on a product already asked about today is not a new product against the day (programme Q31, D8)", async () => {
    const p = await product();
    const first = await ask.create(caller(p), body());
    await video.cancel(caller(p), first.readId);
    const again = await ask.create(caller(p), body());
    const asks = await prisma.assistAsk.findMany({ where: { subjectKey: `product:${p}` }, orderBy: { askedAt: "asc" } });
    expect(asks.map((a) => a.countedAsNew)).toEqual([true, false]);
    expect(again.readId).not.toBe(first.readId);
  });

  it("parts signs the links asked for and reports what the store holds, so an upload resumes from there (spec A2; D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    const fresh = await video.parts(caller(p), readId, { partNumbers: [1, 2, 3] });
    expect(fresh.received).toEqual([]);
    expect(fresh.restarted).toBe(false);
    expect(fresh.links.map((l) => l.partNumber)).toEqual([1, 2, 3]);
    expect(fresh.links[0]!.url).toContain("video/" + readId);
    await sent(readId, [8 * MB, 8 * MB]);
    const resumed = await video.parts(caller(p), readId, { partNumbers: [3] });
    expect(resumed.received).toEqual([{ partNumber: 1, size: 8 * MB }, { partNumber: 2, size: 8 * MB }]);
    expect(resumed.links.map((l) => l.partNumber)).toEqual([3]);
  });

  it("a part past the video's own count is refused, and another shop's read is not found (H1)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    expect((await refusedWith(video.parts(caller(p), readId, { partNumbers: [4] }))).status).toBe(422);
    expect((await refusedWith(video.parts(caller(p, { orgId: fixtures.otherOrgId }), readId, { partNumbers: [1] }))).status).toBe(404);
    expect((await refusedWith(video.read(caller(await product()), readId))).status).toBe(404);
    expect((await refusedWith(video.cancel(caller(p, { orgId: fixtures.otherOrgId }), readId))).status).toBe(404);
  });

  it("an upload the bucket's one-day rule aborted starts again for the same read, from the first part (spec A2; D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body());
    const first = (await row(readId)).uploadId!;
    store.gone.add(first);
    const again = await video.parts(caller(p), readId, { partNumbers: [1] });
    expect(again.restarted).toBe(true);
    expect(again.received).toEqual([]);
    const second = (await row(readId)).uploadId!;
    expect(second).not.toBe(first);
    expect(again.links[0]!.url).toContain(second);
  });

  it("two parts calls with no upload begun start one, and the loser's is aborted (D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body());
    await prisma.videoRead.update({ where: { id: readId }, data: { uploadId: null } });
    await Promise.all([video.parts(caller(p), readId, { partNumbers: [1] }), video.parts(caller(p), readId, { partNumbers: [1] })]);
    const kept = (await row(readId)).uploadId!;
    expect(store.aborted.every((id) => id !== kept)).toBe(true);
    expect(store.aborted.length).toBe(1);
  });

  it("uploaded completes the upload, queues the read and enqueues exactly one job, grouped by the shop; a second call enqueues none (D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    await sent(readId, partsOf(20 * MB));
    expect(await video.uploaded(caller(p), readId)).toMatchObject({ state: "QUEUED", failure: null });
    expect(await video.uploaded(caller(p), readId)).toMatchObject({ state: "QUEUED" });
    const queued = await jobs(readId);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ priority: -7, group_id: fixtures.orgId });
    expect(store.completed).toHaveLength(1);
    expect((await row(readId)).uploadId).toBeNull();
  });

  it("two `uploaded` calls at once enqueue one job: the move to QUEUED is a compare-and-set (D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    await sent(readId, partsOf(20 * MB));
    await Promise.all([video.uploaded(caller(p), readId), video.uploaded(caller(p), readId)]);
    expect(await jobs(readId)).toHaveLength(1);
  });

  it("uploaded before every part arrived is a conflict and leaves the read waiting (D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    expect((await refusedWith(video.uploaded(caller(p), readId))).status).toBe(409);
    await sent(readId, [8 * MB, 8 * MB]);
    store.uploads.get((await row(readId)).uploadId!)!.delete(1);
    expect((await refusedWith(video.uploaded(caller(p), readId))).status).toBe(409);
    expect((await row(readId)).state).toBe("WAITING_UPLOAD");
  });

  it("uploaded compares what arrived with what the device declared: parts in order but short of the bytes is a video cut off, and is not completed (review nit, U2)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    await sent(readId, [8 * MB, 8 * MB]);
    expect((await refusedWith(video.uploaded(caller(p), readId))).status).toBe(409);
    expect(store.completed).toHaveLength(0);
    expect((await row(readId)).state).toBe("WAITING_UPLOAD");
  });

  it("uploaded sums the parts received: past 200 MB the upload is aborted, the read ends TOO_LARGE and its reservation is released (H7)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    const uploadId = (await row(readId)).uploadId!;
    await sent(readId, partsOf(200 * MB + 1));
    expect(await video.uploaded(caller(p), readId)).toMatchObject({ state: "FAILED_FINAL", failure: "TOO_LARGE" });
    expect(store.aborted).toContain(uploadId);
    expect(store.completed).toHaveLength(0);
    expect(await ledger(readId)).toMatchObject({ state: "FAILED", costPaise: 0 });
    expect(await jobs(readId)).toHaveLength(0);
  });

  it("a declared size is not trusted: a video claiming 20 MB that sends 201 MB is refused by what arrived (H7)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    await sent(readId, Array.from({ length: 26 }, () => 8 * MB));
    expect((await video.uploaded(caller(p), readId)).failure).toBe("TOO_LARGE");
  });

  it("Cancel removes a waiting read, aborts its upload and releases the money, and the product stays counted for the day (D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body());
    const uploadId = (await row(readId)).uploadId!;
    expect(await video.cancel(caller(p), readId)).toEqual({ cancelled: true, state: null });
    expect(await prisma.videoRead.count({ where: { id: readId } })).toBe(0);
    expect(store.aborted).toContain(uploadId);
    expect(await ledger(readId)).toMatchObject({ state: "FAILED", costPaise: 0 });
    expect(await prisma.assistAsk.count({ where: { subjectKey: `product:${p}`, countedAsNew: true } })).toBe(1);
  });

  it("Cancel loses to a racing `uploaded`: the read goes on, already paid for (D3)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    await sent(readId, partsOf(20 * MB));
    await video.uploaded(caller(p), readId);
    expect(await video.cancel(caller(p), readId)).toEqual({ cancelled: false, state: "QUEUED" });
    expect((await row(readId)).state).toBe("QUEUED");
    expect((await ledger(readId)).state).toBe("RESERVED");
  });

  it("read answers the state only until done, and the latest read of a product is its newest (D5)", async () => {
    const p = await product();
    expect(await video.latest(caller(p))).toBeNull();
    const { readId } = await ask.create(caller(p), body());
    expect(await video.latest(caller(p))).toMatchObject({ id: readId, state: "WAITING_UPLOAD", text: null, frames: [], numbers: [] });
    expect((await refusedWith(video.latest(caller(p, { orgId: fixtures.otherOrgId })))).status).toBe(404);
  });

  it("a done read shows its words and a link per frame, and none once used or past its seven days (D5, Q9)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body());
    const expiresAt = new Date(Date.now() + 86_400_000);
    await prisma.videoRead.update({
      where: { id: readId },
      data: { state: "DONE", uploadId: null, text: "cotton hai, M L XL", numbers: [{ kind: "stock", amount: "3", unit: null, perSet: null }], seen: "CLEAR", expiresAt, frames: [{ n: 1, atMs: 4_000, caption: "the front" }, { n: 2, atMs: 9_000, caption: "the back" }] },
    });
    const done = await video.read(caller(p), readId);
    expect(done).toMatchObject({ state: "DONE", text: "cotton hai, M L XL", seen: "CLEAR", used: false, expired: false });
    expect(done.frames.map((f) => [f.n, f.url])).toEqual([[1, `https://private.test/frames/${readId}/1.jpg?get`], [2, `https://private.test/frames/${readId}/2.jpg?get`]]);
    await prisma.videoRead.update({ where: { id: readId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await video.read(caller(p), readId)).toMatchObject({ expired: true, text: null, frames: [], numbers: [] });
    await prisma.videoRead.update({ where: { id: readId }, data: { expiresAt, usedAt: new Date() } });
    expect(await video.read(caller(p), readId)).toMatchObject({ used: true, text: null, frames: [] });
  });

  it("the feature switched off after create still lets the video through parts and uploaded (D3; ux D4 Refused)", async () => {
    const p = await product();
    const { readId } = await ask.create(caller(p), body({ bytes: 20 * MB }));
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
    try {
      await video.parts(caller(p), readId, { partNumbers: [1] });
      await sent(readId, partsOf(20 * MB));
      expect((await video.uploaded(caller(p), readId)).state).toBe("QUEUED");
    } finally {
      await grantAllFeatures([fixtures.orgId]);
      await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId }, data: { enabled: true } });
    }
  });

  it("the team's twins count against the product's own shop, honour its switch, and 404 an unknown product (D10)", async () => {
    const p = await product();
    const { POST } = await import("@/app/api/admin/products/[id]/video-reads/route");
    const { POST: partsRoute } = await import("@/app/api/admin/products/[id]/video-reads/[readId]/parts/route");
    const { POST: uploadedRoute } = await import("@/app/api/admin/products/[id]/video-reads/[readId]/uploaded/route");
    const { GET: readRoute, DELETE: cancelRoute } = await import("@/app/api/admin/products/[id]/video-reads/[readId]/route");
    const req = (payload?: unknown) => new Request("http://x", { method: "POST", body: payload ? JSON.stringify(payload) : undefined }) as never;
    const res = await POST(req(body({ bytes: 20 * MB })), { params: Promise.resolve({ id: p }) });
    expect(res.status).toBe(201);
    const { readId } = await res.json();
    expect(await row(readId)).toMatchObject({ orgId: fixtures.orgId, userId: "admin-user" });
    expect((await ledger(readId)).orgId).toBe(fixtures.orgId);
    const ctx = { params: Promise.resolve({ id: p, readId }) };
    expect((await (await partsRoute(req({ partNumbers: [1] }), ctx)).json()).links).toHaveLength(1);
    await sent(readId, partsOf(20 * MB));
    expect((await (await uploadedRoute(req(), ctx)).json()).state).toBe("QUEUED");
    expect((await (await readRoute(req(), ctx)).json()).state).toBe("QUEUED");
    expect((await cancelRoute(req(), ctx)).status).toBe(200);
    expect((await POST(req(body()), { params: Promise.resolve({ id: "no-such-product" }) })).status).toBe(404);
  });
});
