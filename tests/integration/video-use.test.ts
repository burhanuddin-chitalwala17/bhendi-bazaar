/**
 * video-input U3 against the real schema, the private store, the media store and the model stubbed (no network, no key, no ffmpeg):
 * Use this video adds exactly the ticked frames after the photos already there and refuses a second use (A6, H5); an unchanged read
 * applies its stored suggestion with no call and no new ask, even with the feature off, and a changed one says write again (Q13); a
 * product on sale is changed in nothing and handed the frames and the shown video (Q15); a shown video is appended to a draft's gallery,
 * never as its cover (A7); Try again reserves again without counting the product (D8); the Drafts row's line (D10); the team's twins.
 */
import "dotenv/config";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

const adminId = vi.fn(async () => "admin-user");
vi.mock("@/lib/admin-auth", () => ({ requirePlatformAdminId: () => adminId(), requirePlatformAdmin: () => adminId() }));

const objects = new Map<string, Buffer>();
const deleted: string[] = [];
vi.mock("@server/content/private-media/private-object-store", async () => {
  class UploadGone extends Error {}
  class UploadRejected extends Error {}
  return {
    UploadGone,
    UploadRejected,
    startParts: vi.fn(async () => "UP-NEW"),
    presignPart: vi.fn(),
    presignGet: vi.fn(async (key: string) => `https://private.test/${key}`),
    listParts: vi.fn(),
    completeParts: vi.fn(),
    abortParts: vi.fn(async () => undefined),
    deleteObject: vi.fn(async (key: string) => void (deleted.push(key), objects.delete(key))),
    headObject: vi.fn(async (key: string) => (objects.has(key) ? { contentLength: objects.get(key)!.byteLength, contentType: "video/mp4" } : null)),
    readObject: vi.fn(async (key: string) => {
      const found = objects.get(key);
      if (!found) throw new Error("no such object");
      return found;
    }),
    putObject: vi.fn(),
    presignPut: vi.fn(),
  };
});
vi.mock("@server/catalog/object-store", async (original) => {
  const real = await original<typeof import("@server/catalog/object-store")>();
  return {
    ...real,
    putObject: vi.fn(async (key: string) => `https://media.test/${key}`),
    headObject: vi.fn(async () => ({ contentLength: 1_000, contentType: "video/mp4" })),
    publicUrlFor: (key: string) => `https://media.test/${key}`,
    pathnameFor: (url: string) => url.replace("https://media.test/", ""),
    isOwnObjectUrl: (url: string) => url.startsWith("https://media.test/"),
  };
});
vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 8_600 })),
}));

const MB = 1024 * 1024;
const TEXT = "cotton hai, M L XL, price dedh sau";
const NUMBERS = [{ kind: "price", amount: "150", unit: null, perSet: null }];

describe.skipIf(!isDisposableDb)("using a read video, trying again and the Drafts row (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let ask: typeof import("@server/listing/assist/video-ask.service").videoAskService;
  let video: typeof import("@server/content/video/video-read.service").videoReadService;
  let assist: typeof import("@server/listing/assist/assist.service").assistService;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let hashOf: (text: string) => string;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let leaf = "";
  const fetchMock = vi.fn();
  const productIds: string[] = [];
  const assetIds: string[] = [];
  const stamp = Date.now().toString(36);
  const savedKey = process.env.WRITING_GEMINI_API_KEY;
  const startedAt = new Date();
  const me = () => ({ userId: fixtures.userId, team: false });
  const caller = (productId: string) => ({ orgId: fixtures.orgId, userId: fixtures.userId, productId });
  const SUGGESTION = () => ({ name: "Blue cotton kurta", description: "A blue kurta with white thread work.", keyFeatures: ["Cotton", "Sizes M, L and XL"], categoryId: leaf });

  async function photo() {
    const { mediaAssetRepository } = await import("@server/catalog/media-asset.repository");
    const key = `${stamp}/${Math.random().toString(36).slice(2)}.webp`;
    const asset = await mediaAssetRepository.createReady({ orgId: fixtures.orgId, uploaderId: fixtures.userId, ref: `https://media.test/${key}`, objectKey: key, mimeType: "image/webp", bytes: 1000, width: 1200, height: 1200 });
    assetIds.push(asset.id);
    return { id: asset.id, ref: asset.ref };
  }
  async function draft(photos = 1, fields: Record<string, unknown> = {}) {
    const media = await Promise.all(Array.from({ length: photos }, async (_, i) => ({ kind: "IMAGE", ref: (await photo()).ref, isThumbnail: i === 0 })));
    const made = await products.createDraft(fixtures.orgId, { name: `vu-${stamp}-${productIds.length}`, media, ...fields } as never, me());
    productIds.push(made.id);
    return made;
  }
  /** A distinct picture per call, so no two frames are one asset by their hash. */
  const jpeg = async () => await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: Math.floor(Math.random() * 255), g: Math.floor(Math.random() * 255), b: Math.floor(Math.random() * 255) } } }).jpeg().toBuffer();

  /** A read as the job leaves it: `DONE`, its ledger row settled with the suggestion and the words, four frames in the private store. */
  async function done(p: string, over: { showToBuyers?: boolean; text?: string | null; suggestion?: object; fallback?: boolean } = {}) {
    const made = await ask.create(caller(p), { askId: crypto.randomUUID(), mime: "video/mp4", durationMs: 8_000, bytes: 20 * MB, showToBuyers: over.showToBuyers ?? false });
    const first = await prisma.videoRead.findUniqueOrThrow({ where: { id: made.readId } });
    const text = over.text === undefined ? TEXT : over.text;
    const reply = { suggestion: over.suggestion ?? SUGGESTION(), transcript: { text: text ?? "", language: "HINGLISH", heard: "SPEECH", numbers: NUMBERS, contactHeard: false }, seen: "CLEAR", moments: [{ atMs: 1_000, caption: "Front" }] };
    let writingId = first.writingId!;
    // The standard tier's own row replaces the Flex one after a fallback (the read points at it).
    if (over.fallback) {
      await prisma.writing.update({ where: { id: writingId }, data: { state: "FAILED", costPaise: 0, settledAt: new Date() } });
      writingId = (await prisma.writing.create({ data: { idempotencyKey: `video:${made.readId}:std`, purpose: "video_read", orgId: fixtures.orgId, subjectKey: `video:${made.readId}`, attempt: 1, tier: "standard", promptVersion: "video_read.v1", reservedPaise: 300, rateDay: new Date("2026-12-15") } })).id;
    }
    await prisma.writing.update({ where: { id: writingId }, data: { state: "DONE", reply: reply as never, costPaise: 120, modelId: "gemini-3.8-flash", settledAt: new Date() } });
    const photoIds = (await (await import("@server/catalog/product.service")).productService.assistBasis(fixtures.orgId, p))!.photoAssetIds;
    const frames = [1, 2, 3, 4].map((n) => ({ n, atMs: n * 1_000, caption: `Frame ${n}` }));
    for (const f of frames) objects.set(`frames/${made.readId}/${f.n}.jpg`, await jpeg());
    await prisma.videoRead.update({
      where: { id: made.readId },
      data: { state: "DONE", writingId, text, numbers: NUMBERS as never, seen: "CLEAR", frames: frames as never, photoIds, wordsHash: text ? hashOf(text) : null, expiresAt: new Date(Date.now() + 7 * 86_400_000), uploadId: null },
    });
    return { readId: made.readId, writingId };
  }
  const use = (p: string, readId: string, body: Partial<{ frames: number[]; text: string | null; notes: string }> = {}, actor = me()) =>
    ask.use(caller(p), readId, { frames: [], text: TEXT, notes: "", ...body } as never, actor);
  const row = (id: string) => prisma.product.findUniqueOrThrow({ where: { id }, select: { name: true, description: true, keyFeatures: true, categoryId: true, version: true, thumbnail: true, suggestionMarks: true, putOnSaleAt: true } });
  const gallery = (id: string) => prisma.productMedia.findMany({ where: { productId: id }, orderBy: { position: "asc" } });
  const refusedWith = async (promise: Promise<unknown>) => {
    const error = (await promise.then(() => null, (e: unknown) => e)) as { status?: number; message?: string; details?: Array<{ path: string; message: string }> } | null;
    expect(error).not.toBeNull();
    return error!;
  };
  const asks = (p: string) => prisma.assistAsk.count({ where: { subjectKey: `product:${p}` } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ videoAskService: ask } = await import("@server/listing/assist/video-ask.service"));
    ({ videoReadService: video } = await import("@server/content/video/video-read.service"));
    ({ assistService: assist } = await import("@server/listing/assist/assist.service"));
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    hashOf = (await import("@server/content/video/video.types")).wordsHashOf;
    leaf = (await (await import("@server/catalog/category.service")).categoryService.leafPaths())[0]?.id ?? "";
    fixtures = await ensureFixtures();
    await grantAllFeatures([fixtures.orgId, fixtures.otherOrgId]);
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
  });
  beforeEach(() => {
    objects.clear();
    deleted.length = 0;
    fetchMock.mockReset();
  });
  afterEach(async () => {
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: true } });
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    if (!prisma) return;
    const ids = (await prisma.videoRead.findMany({ where: { productId: { in: productIds } }, select: { id: true, shownAssetId: true } }));
    const readIds = ids.map((r) => r.id);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE name = 'jobs' AND (data->'payload'->>'readId' = ANY($1) OR data->'payload'->>'assetId' = ANY($2))`, readIds, [...assetIds, ...ids.flatMap((r) => (r.shownAssetId ? [r.shownAssetId] : []))]);
    await prisma.writing.deleteMany({ where: { OR: [{ subjectKey: { in: [...readIds.map((id) => `video:${id}`), ...productIds.map((id) => `product:${id}`)] } }, { purpose: "video_read", orgId: fixtures.orgId, createdAt: { gte: startedAt } }] } });
    await prisma.assistAsk.deleteMany({ where: { subjectKey: { in: productIds.map((id) => `product:${id}`) } } });
    await prisma.videoRead.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productMeasure.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    // The frames and shown videos these tests imported into the library, found by the folder they were made under.
    await prisma.mediaAsset.deleteMany({ where: { orgId: fixtures.orgId, createdAt: { gte: startedAt }, objectKey: { contains: "/video/" } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
  });

  it("two ticked frames add exactly two photos after the ones already there, in the order ticked; the unticked are never imported (spec A6, H5)", async () => {
    const p = (await draft(2)).id;
    const before = await gallery(p);
    const { readId } = await done(p);
    const out = await use(p, readId, { frames: [3, 1] });
    expect(out.frames).toHaveLength(2);
    const after = await gallery(p);
    expect(after.map((m) => m.kind)).toEqual(["IMAGE", "IMAGE", "IMAGE", "IMAGE"]);
    expect(after.slice(0, 2).map((m) => m.ref)).toEqual(before.map((m) => m.ref));
    expect(after.slice(2).map((m) => m.ref)).toEqual(out.frames.map((f) => f.ref));
    // Frame 3's bytes were first: ticked order, not numeric.
    expect(after.slice(2).every((m) => !m.isThumbnail)).toBe(true);
    expect(out.version).toBe((await row(p)).version);
    // The use answers the draft's gallery with its version, for the device to adopt before its next autosave (D7).
    expect(out.gallery).toEqual({ version: out.version, media: after.map((m) => ({ kind: m.kind, ref: m.ref, isThumbnail: m.isThumbnail, slot: m.slot })) });
    const imported = await prisma.mediaAsset.findMany({ where: { id: { in: out.frames.map((f) => f.assetId) } } });
    expect(imported).toHaveLength(2);
    expect(imported.every((a) => a.kind === "IMAGE" && a.state === "READY" && a.orgId === fixtures.orgId)).toBe(true);
    // Every frame of the read is deleted from the private store once used, ticked or not.
    expect(deleted.filter((k) => k.startsWith(`frames/${readId}/`)).sort()).toEqual([1, 2, 3, 4].map((n) => `frames/${readId}/${n}.jpg`));
  });

  it("the polled read carries the draft's version and gallery while it is offered and after it is used (so a device told ALREADY_USED can adopt it), none on a product on sale (D7, H8)", async () => {
    const p = await draft(2);
    const { readId } = await done(p.id);
    const offered = await video.latest(caller(p.id));
    expect(offered?.gallery).toEqual({ version: (await row(p.id)).version, media: (await gallery(p.id)).map((m) => ({ kind: m.kind, ref: m.ref, isThumbnail: m.isThumbnail, slot: m.slot })) });
    await use(p.id, readId, { frames: [1] });
    const afterUse = await video.latest(caller(p.id));
    expect(afterUse?.used).toBe(true);
    expect(afterUse?.gallery).toEqual({ version: (await row(p.id)).version, media: (await gallery(p.id)).map((m) => ({ kind: m.kind, ref: m.ref, isThumbnail: m.isThumbnail, slot: m.slot })) });
    expect(afterUse?.frames).toEqual([]);
  });

  it("a second use is refused plainly, and so is a read that is not yet read or one past its seven days (spec A6; ux D5 Refused, Stale)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p);
    await use(p, readId, { frames: [1] });
    const again = await refusedWith(use(p, readId, { frames: [2] }));
    expect(again).toMatchObject({ status: 409, message: "What we found was already used on another device.", details: [{ path: "reason", message: "ALREADY_USED" }] });
    expect(await gallery(p)).toHaveLength(2);

    const q = (await draft()).id;
    const waiting = await ask.create(caller(q), { askId: crypto.randomUUID(), mime: "video/mp4", durationMs: 5_000, bytes: 5 * MB, showToBuyers: false });
    expect((await refusedWith(use(q, waiting.readId))).details).toEqual([{ path: "reason", message: "NOT_READ" }]);

    const r = (await draft()).id;
    const old = await done(r);
    await prisma.videoRead.update({ where: { id: old.readId }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    expect(await refusedWith(use(r, old.readId))).toMatchObject({ status: 410, details: [{ path: "reason", message: "EXPIRED" }] });
  });

  it("two devices using the same read at once: exactly one wins, the other is told it was used (spec A6)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p);
    const results = await Promise.allSettled([use(p, readId, { frames: [1] }), use(p, readId, { frames: [1] })]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await gallery(p)).toHaveLength(2);
  });

  it("the compare-and-set itself: of two claims on one read exactly one wins, whichever order they land (spec A6)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p);
    const { videoReadRepository } = await import("@server/content/video/video-read.repository");
    const scope = { id: readId, orgId: fixtures.orgId, productId: p };
    const wins = await Promise.all([videoReadRepository.markUsed(scope, new Date()), videoReadRepository.markUsed(scope, new Date())]);
    expect(wins.filter(Boolean)).toHaveLength(1);
    expect(await videoReadRepository.markUsed(scope, new Date())).toBe(false);
  });

  it("the gallery takes no more than ten, whatever is asked, and never twice the same item (D6)", async () => {
    const { adminProductsRepository } = await import("@server/catalog/product.repository");
    const p = (await draft(9)).id;
    const items = await Promise.all([photo(), photo(), photo()]);
    const out = await adminProductsRepository.appendToGallery(p, fixtures.orgId, [...items, items[0]!].map((i) => ({ kind: "IMAGE" as const, ref: i.ref })), null);
    expect(out!.added).toEqual([items[0]!.ref]);
    expect(await gallery(p)).toHaveLength(10);
    expect((await adminProductsRepository.appendToGallery(p, fixtures.orgId, [{ kind: "IMAGE", ref: items[1]!.ref }], null))!.added).toEqual([]);
    expect(await adminProductsRepository.appendToGallery(p, fixtures.otherOrgId, [{ kind: "IMAGE", ref: items[1]!.ref }], null)).toBeNull();
  });

  it("only a frame the read lists can be named, and a use that fails undoes itself so it can be repeated (H5)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p);
    await prisma.videoRead.update({ where: { id: readId }, data: { frames: [{ n: 1, atMs: 1000, caption: "Front" }] as never } });
    const refused = await refusedWith(use(p, readId, { frames: [2] }));
    expect(refused.status).toBe(422);
    expect((await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } })).usedAt).toBeNull();
    expect(await gallery(p)).toHaveLength(1);
    // The same read is still usable once the request is right.
    expect((await use(p, readId, { frames: [1] })).frames).toHaveLength(1);
  });

  it("frames past the product's photo limit are left out and counted, never more than the gallery holds (D6)", async () => {
    const p = (await draft(9)).id;
    const { readId } = await done(p);
    const out = await use(p, readId, { frames: [1, 2, 3] });
    expect(out.frames).toHaveLength(1);
    expect(out.framesLeftOut).toBe(2);
    expect(await gallery(p)).toHaveLength(10);
  });

  it("a shown video keeps its slot when the gallery is nearly full: the frame is left out, not the video (D6, D7)", async () => {
    const p = (await draft(9)).id;
    const { readId } = await done(p, { showToBuyers: true });
    const imported = await (await import("@server/catalog/media-import.service")).mediaImportService.importVideo(fixtures.orgId, fixtures.userId, Buffer.from(`clip-${stamp}-${Math.random()}`), "video/mp4");
    await prisma.videoRead.update({ where: { id: readId }, data: { shownAssetId: imported.assetId } });
    const out = await use(p, readId, { frames: [1] });
    expect(out).toMatchObject({ framesLeftOut: 1, frames: [] });
    expect((await gallery(p)).map((m) => m.kind).pop()).toBe("VIDEO");
  });

  it("an unchanged read applies its own suggestion to the empty fields, marked, with no call, no new ask and no new charge (Q13; spec A4)", async () => {
    const p = (await draft()).id;
    const { readId, writingId } = await done(p);
    const asksBefore = await asks(p);
    const spent = await prisma.writing.count({ where: { orgId: fixtures.orgId, createdAt: { gte: startedAt } } });
    const out = await use(p, readId, { frames: [] });
    expect(out.suggestion).toMatchObject({ mode: "applied", writingId });
    expect(out.suggestion.applied.sort()).toEqual(["categoryId", "description", "keyFeatures"]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await asks(p)).toBe(asksBefore);
    expect(await prisma.writing.count({ where: { orgId: fixtures.orgId, createdAt: { gte: startedAt } } })).toBe(spent);
    const product = await row(p);
    expect(product).toMatchObject({ description: "A blue kurta with white thread work.", keyFeatures: ["Cotton", "Sizes M, L and XL"], categoryId: leaf });
    // The name the shop typed is never replaced; the fields it filled are marked with the read's own row.
    expect(product.name).toMatch(/^vu-/);
    expect(product.suggestionMarks).toEqual({ description: writingId, keyFeatures: writingId, categoryId: writingId });
    // A mark naming the read's row passes the marks' check on the next save, because the row is filed under the product.
    const { suggestionMarksService } = await import("@server/catalog/suggestion-marks.service");
    expect(await suggestionMarksService.checked(fixtures.orgId, p, { description: writingId })).toEqual({ description: writingId });
    // What was said goes: the read's words, their hash, the ledger's transcript; the suggestion stays under its row.
    expect(await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } })).toMatchObject({ text: null, numbers: null, wordsHash: null });
    const ledger = (await prisma.writing.findUniqueOrThrow({ where: { id: writingId } })).reply as Record<string, unknown>;
    expect(ledger.transcript).toBeUndefined();
    expect((ledger.suggestion as { name: string }).name).toBe("Blue cotton kurta");
  });

  it("the paid suggestion lands with the AI listing switch off after the read, and whichever tier answered: it is read from the row the read points at (Q13, Q33; ux D4 Refused)", async () => {
    const p = (await draft()).id;
    const { readId, writingId } = await done(p, { fallback: true });
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
    const out = await use(p, readId);
    expect(out.suggestion).toMatchObject({ mode: "applied", writingId });
    expect((await row(p)).suggestionMarks).toMatchObject({ description: writingId });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("corrected words, notes typed or a photo added since the upload say write again, and nothing is applied (Q13)", async () => {
    const corrected = (await draft()).id;
    const a = await done(corrected);
    expect((await use(corrected, a.readId, { text: `${TEXT} and silk` })).suggestion).toMatchObject({ mode: "write_again", applied: [] });
    expect(await row(corrected)).toMatchObject({ description: null });

    const noted = (await draft()).id;
    const b = await done(noted);
    expect((await use(noted, b.readId, { notes: "sleeves are full" })).suggestion.mode).toBe("write_again");

    const more = (await draft()).id;
    const c = await done(more);
    const extra = await photo();
    const { adminProductsRepository } = await import("@server/catalog/product.repository");
    await adminProductsRepository.appendToGallery(more, fixtures.orgId, [{ kind: "IMAGE", ref: extra.ref }], null);
    expect((await use(more, c.readId)).suggestion).toMatchObject({ mode: "write_again", applied: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a trailing space in the words is not a correction (Q13)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p);
    expect((await use(p, readId, { text: `  ${TEXT} \n` })).suggestion.mode).toBe("applied");
  });

  it("a photo the read saw that was removed means its suggestion is not used (Q13; ai-listing-assist Q34)", async () => {
    const p = (await draft(2)).id;
    const { readId } = await done(p);
    const [, second] = await gallery(p);
    await prisma.productMedia.delete({ where: { id: second!.id } });
    expect((await use(p, readId)).suggestion).toMatchObject({ mode: "photos_changed", applied: [] });
    expect(await row(p)).toMatchObject({ description: null });
  });

  it("a read with no suggestion in it applies nothing and says so; a dark one's words are still the shop's to use (A8)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p, { suggestion: {}, text: null });
    expect((await use(p, readId, { text: null })).suggestion).toMatchObject({ mode: "none", applied: [] });
  });

  it("on a product on sale nothing is applied or added: the frames and the shown video come back for the form, which Saves them (Q15; ai-listing-assist Q30)", async () => {
    const made = await draft(1, { description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const before = await row(made.id);
    const galleryBefore = await gallery(made.id);
    const { readId, writingId } = await done(made.id, { showToBuyers: true });
    // A product on sale's gallery only Save changes: the poll offers no gallery to adopt (D7).
    expect((await video.latest(caller(made.id)))?.gallery).toBeNull();
    // The shown copy is still being made: the product on sale cannot be handed a video that is not there yet.
    expect((await refusedWith(use(made.id, readId, { frames: [1] }))).details).toEqual([{ path: "reason", message: "NOT_READ" }]);
    const imported = await (await import("@server/catalog/media-import.service")).mediaImportService.importVideo(fixtures.orgId, fixtures.userId, await sharp({ create: { width: 8, height: 8, channels: 3, background: "red" } }).png().toBuffer(), "video/mp4");
    await prisma.videoRead.update({ where: { id: readId }, data: { shownAssetId: imported.assetId } });
    const out = await use(made.id, readId, { frames: [2] });
    expect(out).toMatchObject({ onSale: true, version: null, gallery: null });
    expect(out.frames).toHaveLength(1);
    expect(out.shown).toEqual({ assetId: imported.assetId, ref: imported.ref });
    expect(out.suggestion).toMatchObject({ mode: "offered", writingId, applied: [] });
    expect(out.suggestion.offers.description).toBeTruthy();
    expect(await row(made.id)).toEqual(before);
    expect(await gallery(made.id)).toEqual(galleryBefore);
  });

  it("a video shown to buyers joins a draft's gallery after its photos, never as the cover, and moves the version so an autosave cannot erase it (A7; D7)", async () => {
    const p = await draft(2);
    const { readId } = await done(p.id, { showToBuyers: true });
    const { videoRunService } = await import("@server/content/video/video-run.service");
    await prisma.videoRead.update({ where: { id: readId }, data: { claimedAt: null } });
    const claimed = await videoRunService.run({ orgId: fixtures.orgId, productId: p.id, readId }, false);
    expect(claimed).toBe("original gone");
    objects.set(`video/${readId}`, Buffer.from("original video bytes"));
    expect(await videoRunService.run({ orgId: fixtures.orgId, productId: p.id, readId }, false)).toBe("DONE, shown copy made");
    const items = await gallery(p.id);
    expect(items.map((m) => m.kind)).toEqual(["IMAGE", "IMAGE", "VIDEO"]);
    expect(items.map((m) => m.isThumbnail)).toEqual([true, false, false]);
    expect((await row(p.id)).version).toBe(p.version + 1);
    // An autosave from the version the device last saw is refused, so the video is not erased unseen.
    await expect(products.saveDraft(p.id, fixtures.orgId, { seenVersion: p.version, name: "Renamed" } as never, me())).rejects.toMatchObject({ status: 409 });
    const read = await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } });
    expect(read.shownAssetId).toBe(items[2]!.assetId);
    expect(deleted).toContain(`video/${readId}`);
    // Using the read afterwards finds the video already in the gallery and adds only the frame.
    const out = await use(p.id, readId, { frames: [1] });
    expect(out.shown).toBeNull();
    expect((await gallery(p.id)).map((m) => m.kind)).toEqual(["IMAGE", "IMAGE", "VIDEO", "IMAGE"]);
  });

  it("a draft with only a video and no photo keeps no cover from it: the first ticked frame becomes the cover (A6, product-video)", async () => {
    const p = await draft(0);
    const { readId } = await done(p.id, { showToBuyers: true });
    const { videoRunService } = await import("@server/content/video/video-run.service");
    objects.set(`video/${readId}`, Buffer.from("original video bytes"));
    await videoRunService.run({ orgId: fixtures.orgId, productId: p.id, readId }, false);
    expect((await row(p.id)).thumbnail).toBeNull();
    await use(p.id, readId, { frames: [1, 2] });
    const items = await gallery(p.id);
    expect(items.map((m) => [m.kind, m.isThumbnail])).toEqual([["VIDEO", false], ["IMAGE", true], ["IMAGE", false]]);
    expect((await row(p.id)).thumbnail).toBe(items[1]!.ref);
  });

  it("what was said is gone from the ledger once used, and the daily clean-up keeps the used read's suggestion, since the product's marks name it (H2, D9)", async () => {
    const p = (await draft()).id;
    const { readId, writingId } = await done(p);
    await use(p, readId);
    const { videoRunService } = await import("@server/content/video/video-run.service");
    await prisma.videoRead.update({ where: { id: readId }, data: { text: TEXT, wordsHash: "x" } });
    await prisma.videoRead.update({ where: { id: readId }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    await videoRunService.purge(new Date());
    const reply = (await prisma.writing.findUniqueOrThrow({ where: { id: writingId } })).reply as { suggestion?: { name?: string } } | null;
    expect(reply?.suggestion?.name).toBe("Blue cotton kurta");
    expect(await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } })).toMatchObject({ text: null, wordsHash: null });
  });

  it("without showToBuyers no media asset of a video exists after the use (A7)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p);
    const videos = await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId, kind: "VIDEO", createdAt: { gte: startedAt } } });
    const out = await use(p, readId, { frames: [1] });
    expect(out.shown).toBeNull();
    expect(await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId, kind: "VIDEO", createdAt: { gte: startedAt } } })).toBe(videos);
    expect((await gallery(p)).some((m) => m.kind === "VIDEO")).toBe(false);
  });

  it("another shop's read or product reads as not found (H1)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p);
    await expect(ask.use({ ...caller(p), orgId: fixtures.otherOrgId }, readId, { frames: [], text: TEXT, notes: "" } as never, me())).rejects.toMatchObject({ status: 404 });
    await expect(ask.retry({ ...caller(p), orgId: fixtures.otherOrgId }, readId)).rejects.toMatchObject({ status: 404 });
  });

  describe("Try again (D8)", () => {
    async function failedPassing(p: string, over: { held?: boolean } = {}) {
      const made = await ask.create(caller(p), { askId: crypto.randomUUID(), mime: "video/mp4", durationMs: 8_000, bytes: 20 * MB, showToBuyers: false });
      const first = await prisma.videoRead.findUniqueOrThrow({ where: { id: made.readId } });
      await prisma.writing.update({ where: { id: first.writingId! }, data: { state: "FAILED", costPaise: 0, settledAt: new Date() } });
      await prisma.videoRead.update({ where: { id: made.readId }, data: { state: "FAILED_PASSING", failure: "UNAVAILABLE", uploadId: null } });
      if (over.held) objects.set(`video/${made.readId}`, Buffer.from("video"));
      return made.readId;
    }
    const jobs = (readId: string) => prisma.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM pgboss.job WHERE name = 'jobs' AND data->>'type' = 'content.video-read' AND data->'payload'->>'readId' = $1`, readId);

    it("with the video still in the store: reserves again, raises the attempt, queues the job, and counts nothing new (spec A9; D8)", async () => {
      const p = (await draft()).id;
      const readId = await failedPassing(p, { held: true });
      const asksBefore = await asks(p);
      const out = await ask.retry(caller(p), readId);
      expect(out).toMatchObject({ readId, state: "QUEUED" });
      const after = await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } });
      expect(after).toMatchObject({ state: "QUEUED", attempt: 2, failure: null, claimedAt: null });
      expect(await asks(p)).toBe(asksBefore);
      const rows = await prisma.writing.findMany({ where: { subjectKey: `video:${readId}` }, orderBy: { attempt: "asc" } });
      expect(rows.map((r) => [r.attempt, r.state])).toEqual([[1, "FAILED"], [2, "RESERVED"]]);
      expect(after.writingId).toBe(rows[1]!.id);
      expect(await jobs(readId)).toHaveLength(1);
    });

    it("with the video gone: starts a new upload for the same read from the phone's copy (D8)", async () => {
      const p = (await draft()).id;
      const readId = await failedPassing(p);
      const out = await ask.retry(caller(p), readId);
      expect(out).toMatchObject({ readId, state: "WAITING_UPLOAD", partCount: 3 });
      expect(await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } })).toMatchObject({ state: "WAITING_UPLOAD", attempt: 2, uploadId: "UP-NEW" });
      expect(await jobs(readId)).toHaveLength(0);
    });

    it("only on FAILED_PASSING, once: a double tap, a read in progress or one that finished is refused (D8)", async () => {
      const p = (await draft()).id;
      const readId = await failedPassing(p, { held: true });
      const results = await Promise.allSettled([ask.retry(caller(p), readId), ask.retry(caller(p), readId)]);
      expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(await prisma.writing.count({ where: { subjectKey: `video:${readId}`, state: "RESERVED" } })).toBe(1);
      expect((await refusedWith(ask.retry(caller(p), readId))).status).toBe(409);
      const finished = await done((await draft()).id);
      expect((await refusedWith(ask.retry(caller((await prisma.videoRead.findUniqueOrThrow({ where: { id: finished.readId } })).productId), finished.readId))).status).toBe(409);
    });

    it("a read that did not fail passing is refused as such, before the money is asked: a finished read is 409 even with none left (D8)", async () => {
      const p = (await draft()).id;
      const { readId } = await done(p);
      process.env.SHOP_MONTHLY_PAISE = "0";
      try {
        expect((await refusedWith(ask.retry(caller(p), readId))).status).toBe(409);
      } finally {
        delete process.env.SHOP_MONTHLY_PAISE;
      }
    });

    it("is refused for the money and the shop's switch like any ask, and reserves nothing then (spec A9)", async () => {
      const p = (await draft()).id;
      const readId = await failedPassing(p, { held: true });
      process.env.SHOP_MONTHLY_PAISE = "0";
      try {
        expect((await refusedWith(ask.retry(caller(p), readId))).details?.[0]).toMatchObject({ message: "SHOP_MONEY" });
      } finally {
        delete process.env.SHOP_MONTHLY_PAISE;
      }
      await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
      expect((await refusedWith(ask.retry(caller(p), readId))).details?.[0]).toMatchObject({ message: "FEATURE_OFF" });
      expect(await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } })).toMatchObject({ state: "FAILED_PASSING", attempt: 1 });
      expect(await prisma.writing.count({ where: { subjectKey: `video:${readId}`, state: "RESERVED" } })).toBe(0);
    });

    it("the move itself is a compare-and-set on the state and the attempt seen: a stale tap or a read past failing moves nothing (D8)", async () => {
      const { videoReadRepository } = await import("@server/content/video/video-read.repository");
      const p = (await draft()).id;
      const readId = await failedPassing(p, { held: true });
      const scope = { id: readId, orgId: fixtures.orgId, productId: p };
      const writingId = (await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } })).writingId!;
      const go = (attempt: number, id = scope) => prisma.$transaction((tx) => videoReadRepository.retry(id, attempt, writingId, "QUEUED", new Date(), tx));
      expect(await go(7)).toBeNull();
      expect(await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } })).toMatchObject({ state: "FAILED_PASSING", attempt: 1 });
      expect(await go(1)).toMatchObject({ state: "QUEUED", attempt: 2 });
      // Now it is queued, not failed: the same tap again finds nothing to move.
      expect(await go(2)).toBeNull();
      expect(await prisma.videoRead.findUniqueOrThrow({ where: { id: readId } })).toMatchObject({ state: "QUEUED", attempt: 2 });
    });

    it("is refused while another read of the product is in progress (H9)", async () => {
      const p = (await draft()).id;
      const readId = await failedPassing(p, { held: true });
      await ask.create(caller(p), { askId: crypto.randomUUID(), mime: "video/mp4", durationMs: 5_000, bytes: 5 * MB, showToBuyers: false });
      expect((await refusedWith(ask.retry(caller(p), readId))).status).toBe(409);
    });
  });

  describe("write it again, naming the read (Q13)", () => {
    it("a photo the read saw that was removed is not asked about and charges nothing (ai-listing-assist Q34)", async () => {
      const p = (await draft(2)).id;
      const { readId } = await done(p);
      await use(p, readId, { text: `${TEXT} more` });
      const [, second] = await gallery(p);
      await prisma.productMedia.delete({ where: { id: second!.id } });
      const result = await assist.suggest({ orgId: fixtures.orgId, productId: p, askId: crypto.randomUUID(), notes: "x", readId, arrivedAt: Date.now(), signal: new AbortController().signal });
      expect(result).toMatchObject({ status: "photos_changed", applied: [], writingId: null });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("a read that is not this product's, or not used, is not found", async () => {
      const p = (await draft()).id;
      const q = (await draft()).id;
      const { readId } = await done(q);
      const input = { orgId: fixtures.orgId, askId: crypto.randomUUID(), notes: "x", arrivedAt: Date.now(), signal: new AbortController().signal };
      await expect(assist.suggest({ ...input, productId: p, readId })).rejects.toMatchObject({ status: 404 });
      await expect(assist.suggest({ ...input, productId: q, askId: crypto.randomUUID(), readId })).rejects.toMatchObject({ status: 404 });
    });
  });

  it("the Drafts row says Watching while it is read, ready once found and unused, and nothing after (D10; Q9)", async () => {
    const [w, r, u, e, f] = [(await draft()).id, (await draft()).id, (await draft()).id, (await draft()).id, (await draft()).id];
    const waiting = await ask.create(caller(w), { askId: crypto.randomUUID(), mime: "video/mp4", durationMs: 5_000, bytes: 5 * MB, showToBuyers: false });
    const ready = await done(r);
    const used = await done(u);
    await use(u, used.readId);
    const expired = await done(e);
    await prisma.videoRead.update({ where: { id: expired.readId }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    const failed = await ask.create(caller(f), { askId: crypto.randomUUID(), mime: "video/mp4", durationMs: 5_000, bytes: 5 * MB, showToBuyers: false });
    await prisma.videoRead.update({ where: { id: failed.readId }, data: { state: "FAILED_FINAL", failure: "UNREADABLE" } });
    const lines = await video.statesFor([w, r, u, e, f, "no-such-product"]);
    expect(Object.fromEntries(lines)).toEqual({ [w]: "watching", [r]: "ready" });
    await prisma.videoRead.update({ where: { id: waiting.readId }, data: { state: "READING" } });
    expect((await video.statesFor([w])).get(w)).toBe("watching");
    // Only the newest read speaks: a finished one after a failed one, or a stale waiting one, reads for itself.
    await prisma.videoRead.update({ where: { id: waiting.readId }, data: { createdAt: new Date(Date.now() - 2 * 86_400_000), state: "WAITING_UPLOAD" } });
    expect((await video.statesFor([w])).has(w)).toBe(false);
    expect(ready.readId).toBeTruthy();
  });

  it("the Drafts shelf's row carries the line from content (D10)", async () => {
    const p = (await draft()).id;
    await done(p);
    const { draftRow } = await import("@/data-access-layer/admin/product-rows");
    const lines = await video.statesFor([p]);
    const row = draftRow({ id: p, name: "x", sku: null, price: null, currency: "INR", stock: 0, stockByLocation: [], lowStockThreshold: 2, flags: [], thumbnail: null, weight: null, description: null, categoryId: null, lastEditedAt: new Date(), teamEditedAt: null, createdAt: new Date(), category: null, org: { id: fixtures.orgId, name: "o", code: "O" } }, false, lines.get(p) ?? null);
    expect(row.draft?.videoRead).toBe("ready");
  });

  it("the team's twins use and retry against the product's own shop (D10)", async () => {
    const p = (await draft()).id;
    const { readId } = await done(p);
    // A platform admin is a user row; the fixture user stands for one.
    adminId.mockResolvedValue(fixtures.userId);
    const { POST: useRoute } = await import("@/app/api/admin/products/[id]/video-reads/[readId]/use/route");
    const { POST: retryRoute } = await import("@/app/api/admin/products/[id]/video-reads/[readId]/retry/route");
    const req = (payload: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(payload) }) as never;
    const ctx = { params: Promise.resolve({ id: p, readId }) };
    expect((await useRoute(req({ frames: [], text: "wrong", unknown: 1 }), ctx)).status).toBe(400);
    const res = await useRoute(req({ frames: [1], text: TEXT, notes: "" }), ctx);
    const answer = await res.json();
    expect(res.status, JSON.stringify(answer)).toBe(200);
    expect(answer.suggestion.mode).toBe("applied");
    expect((await retryRoute(req({}), ctx)).status).toBe(409);
    expect(await prisma.productMedia.count({ where: { productId: p } })).toBe(2);
  });
});
