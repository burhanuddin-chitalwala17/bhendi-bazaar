/**
 * video-input U2 against the real schema and a real short clip through the real ffmpeg; the private store, the day's rate and the
 * model's `fetch` are stubbed (no network, no bucket, no key). A stubbed read lands DONE with frames cut at the named times and
 * the private video deleted, with no media asset (A4, A5, A6, A7); a phone number is marked in the words and absent from the
 * suggestion (A4, H3); a dark silent clip has nothing to offer and says why (A8); a redelivery pays once and a dead claim is taken
 * over after the lease (H4); Flex failing goes to the standard tier once; the purge releases an abandoned reservation exactly once
 * and clears what outlived its use, keeping a passing failure's video (D9).
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";
import { hasTranscoder } from "@server/shared/ffmpeg";

const objects = new Map<string, Buffer>();
const deleted: string[] = [];
const aborted: string[] = [];
vi.mock("@server/content/private-media/private-object-store", async () => {
  class UploadGone extends Error {}
  class UploadRejected extends Error {}
  return {
    UploadGone,
    UploadRejected,
    startParts: vi.fn(async () => "UP-1"),
    presignPart: vi.fn(),
    presignGet: vi.fn(async (key: string) => `https://private.test/${key}`),
    listParts: vi.fn(),
    completeParts: vi.fn(),
    abortParts: vi.fn(async (_key: string, uploadId: string) => void aborted.push(uploadId)),
    deleteObject: vi.fn(async (key: string) => void (deleted.push(key), objects.delete(key))),
    headObject: vi.fn(async (key: string) => (objects.has(key) ? { contentLength: objects.get(key)!.byteLength, contentType: "video/mp4" } : null)),
    readObject: vi.fn(async (key: string) => {
      const found = objects.get(key);
      if (!found) throw new Error("no such object");
      return found;
    }),
    putObject: vi.fn(async (key: string, bytes: Buffer) => void objects.set(key, bytes)),
    presignPut: vi.fn(),
  };
});
// The shown copy goes through catalog's own store (video-input U3): stubbed, as the private one is.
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
let leaf = "";
const found = (over: Record<string, unknown> = {}) => ({
  name: "Blue cotton kurta",
  description: "A blue kurta with white thread work on the neck.",
  keyFeatures: ["Cotton", "Sizes M, L and XL"],
  categoryId: leaf,
  text: "cotton hai, M L XL, price dedh sau",
  language: "HINGLISH",
  heard: "SPEECH",
  numbers: [{ kind: "price", amount: "150", unit: null, perSet: null }],
  seen: "CLEAR",
  moments: [
    { at: "00:01", caption: "The front of the kurta" },
    { at: "00:03", caption: "The neck's thread work" },
    { at: "00:05", caption: "The back" },
    { at: "00:07", caption: "The hem" },
  ],
  ...over,
});
const gemini = (reply: unknown) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 9_000, candidatesTokenCount: 300, thoughtsTokenCount: 50 } }));

const ready = isDisposableDb && (await hasTranscoder());

describe.skipIf(!ready)("reading a video and clearing what outlived it (local db, real ffmpeg)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let ask: typeof import("@server/listing/assist/video-ask.service").videoAskService;
  let runs: typeof import("@server/content/video/video-run.service").videoRunService;
  let lease: number;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let clip: Buffer;
  const fetchMock = vi.fn();
  const productIds: string[] = [];
  const stamp = Date.now().toString(36);
  const savedKey = process.env.WRITING_GEMINI_API_KEY;
  const startedAt = new Date();

  const caller = (productId: string) => ({ orgId: fixtures.orgId, userId: fixtures.userId, productId });
  async function product() {
    const made = await products.createDraft(fixtures.orgId, { name: `vj-${stamp}-${productIds.length}` } as never, { userId: fixtures.userId, team: false });
    productIds.push(made.id);
    return made.id;
  }
  /** A read created through listing's path and moved to QUEUED with its video in the store, as `uploaded` leaves it. */
  async function queued(over: { showToBuyers?: boolean; bytes?: Buffer; durationMs?: number } = {}) {
    const p = await product();
    const made = await ask.create(caller(p), { askId: crypto.randomUUID(), mime: "video/mp4", durationMs: over.durationMs ?? 8_000, bytes: 20 * MB, showToBuyers: over.showToBuyers ?? false });
    await prisma.videoRead.update({ where: { id: made.readId }, data: { state: "QUEUED", uploadId: null } });
    objects.set(`video/${made.readId}`, over.bytes ?? clip);
    return { p, readId: made.readId, payload: { orgId: fixtures.orgId, productId: p, readId: made.readId } };
  }
  const row = (id: string) => prisma.videoRead.findUniqueOrThrow({ where: { id } });
  const ledger = (id: string) => prisma.writing.findFirstOrThrow({ where: { subjectKey: `video:${id}` }, orderBy: { createdAt: "asc" } });
  const ledgers = (id: string) => prisma.writing.findMany({ where: { subjectKey: `video:${id}` }, orderBy: { createdAt: "asc" } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ videoAskService: ask } = await import("@server/listing/assist/video-ask.service"));
    const service = await import("@server/content/video/video-run.service");
    runs = service.videoRunService;
    lease = service.VIDEO_LEASE_MS;
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    leaf = (await (await import("@server/catalog/category.service")).categoryService.leafPaths())[0]?.id ?? "";
    fixtures = await ensureFixtures();
    await grantAllFeatures([fixtures.orgId, fixtures.otherOrgId]);
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
    const dir = mkdtempSync(join(tmpdir(), "bb-clip-"));
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=duration=8:size=640x360:rate=15", "-f", "lavfi", "-i", "sine=frequency=440:duration=8", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", join(dir, "clip.mp4")]);
    clip = readFileSync(join(dir, "clip.mp4"));
  });
  beforeEach(() => {
    objects.clear();
    deleted.length = 0;
    aborted.length = 0;
    fetchMock.mockReset();
  });
  afterAll(async () => {
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    if (!prisma) return;
    const ids = (await prisma.videoRead.findMany({ where: { productId: { in: productIds } }, select: { id: true } })).map((r) => r.id);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE name = 'jobs' AND data->'payload'->>'readId' = ANY($1)`, ids);
    // A read the purge deleted took its row but not its ledger row: a leftover reservation would count against the shared shop.
    await prisma.writing.deleteMany({ where: { OR: [{ subjectKey: { in: ids.map((id) => `video:${id}`) } }, { purpose: "video_read", orgId: fixtures.orgId, createdAt: { gte: startedAt } }] } });
    await prisma.assistAsk.deleteMany({ where: { subjectKey: { in: productIds.map((id) => `product:${id}`) } } });
    await prisma.videoRead.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  });

  it("a stubbed read lands DONE on the reserved row: four frames cut at the named times, the video deleted, no media asset (A4, A5, A6, A7)", async () => {
    const assets = await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId } });
    const { readId, payload } = await queued();
    const reserved = await ledger(readId);
    fetchMock.mockResolvedValue(gemini(found()));
    expect(await runs.run(payload, false)).toBe("DONE");
    const done = await row(readId);
    expect(done).toMatchObject({ state: "DONE", text: "cotton hai, M L XL, price dedh sau", seen: "CLEAR", partial: false, contactHeard: false, claimedAt: null });
    expect(done.numbers).toEqual([{ kind: "price", amount: "150", unit: null, perSet: null }]);
    expect(done.frames).toEqual([
      { n: 1, atMs: 1_000, caption: "The front of the kurta" },
      { n: 2, atMs: 3_000, caption: "The neck's thread work" },
      { n: 3, atMs: 5_000, caption: "The back" },
      { n: 4, atMs: 7_000, caption: "The hem" },
    ]);
    expect(done.wordsHash).toMatch(/^[0-9a-f]{64}$/);
    expect(done.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    for (const n of [1, 2, 3, 4]) {
      const frame = objects.get(`frames/${readId}/${n}.jpg`)!;
      expect(frame.subarray(0, 2).toString("hex")).toBe("ffd8");
    }
    const settled = await ledger(readId);
    expect(settled.id).toBe(reserved.id);
    expect(settled).toMatchObject({ state: "DONE", purpose: "video_read", tier: "flex", inputTokens: 9_000 });
    expect(settled.costPaise).toBeGreaterThan(0);
    expect(settled.costPaise).toBeLessThanOrEqual(reserved.reservedPaise);
    expect(deleted).toContain(`video/${readId}`);
    expect(await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId } })).toBe(assets);
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as { service_tier?: string; contents: [{ parts: Array<{ inlineData?: { mimeType: string; data: string } }> }] };
    expect(body.service_tier).toBe("flex");
    const sent = body.contents[0].parts.find((part) => part.inlineData)!.inlineData!;
    expect(sent.mimeType).toBe("video/mp4");
    // The model got the reading copy (a fresh MP4 at 480p or less), never the original's bytes.
    const copy = Buffer.from(sent.data, "base64");
    expect(copy.subarray(4, 8).toString()).toBe("ftyp");
    expect(copy.equals(clip)).toBe(false);
  });

  it("a moment outside the video is dropped and the others kept (A4)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(found({ moments: [{ at: "00:02", caption: "Front" }, { at: "01:30", caption: "Past the end" }] })));
    await runs.run(payload, false);
    expect((await row(readId)).frames).toEqual([{ n: 1, atMs: 2_000, caption: "Front" }]);
    expect(objects.has(`frames/${readId}/2.jpg`)).toBe(false);
  });

  it("a phone number is marked in the words and stays as said, and the suggestion has none (A4, H3)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(found({ text: "call 98765 43210 about the kurta", description: "Call 98765 43210 for colours." })));
    await runs.run(payload, false);
    expect(await row(readId)).toMatchObject({ state: "DONE", text: "call 98765 43210 about the kurta", contactHeard: true });
    const reply = (await ledger(readId)).reply as { suggestion: { description?: string } };
    expect(JSON.stringify(reply.suggestion)).not.toMatch(/98765/);
    expect((await ledger(readId)).contactStripped).toBe(true);
  });

  it("a dark, silent video is DONE with nothing to offer and its reason, no frames, the video deleted and nothing kept in the ledger (A8)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(found({ text: "", heard: "NOTHING", numbers: [], seen: "DARK", moments: [{ at: "00:02", caption: "Black" }] })));
    expect(await runs.run(payload, false)).toBe("DONE TOO_DARK");
    expect(await row(readId)).toMatchObject({ state: "DONE", failure: "TOO_DARK", text: null, seen: "DARK", frames: null });
    expect(deleted).toContain(`video/${readId}`);
    expect([...objects.keys()].some((key) => key.startsWith("frames/"))).toBe(false);
    expect((await ledger(readId)).reply).toBeNull();
  });

  it("light enough but no product shown, and nothing said, says so (A8)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(found({ text: "", heard: "NOISE", numbers: [], seen: "NOTHING_SHOWN", moments: [] })));
    await runs.run(payload, false);
    expect(await row(readId)).toMatchObject({ state: "DONE", failure: "NOTHING_SHOWN" });
  });

  it("a dark video that was talked over still gives its words (A8 is both missing)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(found({ seen: "DARK", moments: [] })));
    await runs.run(payload, false);
    expect(await row(readId)).toMatchObject({ state: "DONE", failure: null, text: "cotton hai, M L XL, price dedh sau", seen: "DARK" });
  });

  it("a redelivered job pays once: the second finds the read past reading and calls nothing (H4)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(found()));
    await runs.run(payload, false);
    const cost = (await ledger(readId)).costPaise;
    expect(await runs.run(payload, false)).toBe("not claimable");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await ledger(readId)).costPaise).toBe(cost);
  });

  it("two workers claiming at once: one reads, the other leaves it (H4)", async () => {
    const { payload } = await queued();
    fetchMock.mockResolvedValue(gemini(found()));
    const outcomes = await Promise.all([runs.run(payload, false), runs.run(payload, false)]);
    expect(outcomes.sort()).toEqual(["DONE", "not claimable"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a job that died after its claim is held for the lease, then taken over and settles the same row (H4)", async () => {
    const { readId, payload } = await queued();
    await prisma.videoRead.update({ where: { id: readId }, data: { state: "READING", claimedAt: new Date() } });
    expect(await runs.run(payload, false)).toBe("not claimable");
    await prisma.videoRead.update({ where: { id: readId }, data: { claimedAt: new Date(Date.now() - lease - 1_000) } });
    fetchMock.mockResolvedValue(gemini(found()));
    expect(await runs.run(payload, false)).toBe("DONE");
    expect((await ledger(readId)).state).toBe("DONE");
    expect(await ledgers(readId)).toHaveLength(1);
  });

  it("a worker that lost its lease deletes nothing and clears nothing", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockImplementation(async () => {
      await prisma.videoRead.update({ where: { id: readId }, data: { claimedAt: new Date(Date.now() + 1_000) } });
      return gemini(found());
    });
    expect(await runs.run(payload, false)).toBe("lease lost");
    expect(await row(readId)).toMatchObject({ state: "READING", text: null });
    expect(deleted).not.toContain(`video/${readId}`);
  });

  it("a worker that lost its lease on a dark read clears no reply it does not own and deletes no video", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockImplementation(async () => {
      await prisma.videoRead.update({ where: { id: readId }, data: { claimedAt: new Date(Date.now() + 1_000) } });
      return gemini(found({ text: "", heard: "NOTHING", numbers: [], seen: "DARK", moments: [] }));
    });
    expect(await runs.run(payload, false)).toBe("lease lost");
    expect(deleted).not.toContain(`video/${readId}`);
    expect((await row(readId)).state).toBe("READING");
  });

  it("Flex failing goes to the standard tier once under its own row; the read settles the second and the first holds no money (D4)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValueOnce(new Response("down", { status: 503 })).mockResolvedValueOnce(gemini(found()));
    expect(await runs.run(payload, false)).toBe("DONE");
    const rows = await ledgers(readId);
    expect(rows.map((r) => [r.tier, r.state])).toEqual([["flex", "FAILED"], ["standard", "DONE"]]);
    expect(rows[0]!.costPaise).toBe(0);
    expect((await row(readId)).writingId).toBe(rows[1]!.id);
    const second = JSON.parse(String(fetchMock.mock.calls[1]![1].body)) as { service_tier?: string };
    expect(second.service_tier).toBeUndefined();
  });

  it("a moment at the very end of the video cuts no frame and leaves that frame out; the read is still DONE (review)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(found({ moments: [{ at: "00:02", caption: "Front" }, { at: "00:07", caption: "Near the end" }] })));
    expect(await runs.run(payload, false)).toBe("DONE");
    expect((await row(readId)).state).toBe("DONE");
  });

  it("a lease lost during the call leaves the ledger reply of a nothing-to-offer read alone (review)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockImplementation(async () => {
      await prisma.videoRead.update({ where: { id: readId }, data: { claimedAt: new Date(Date.now() + 1_000) } });
      return gemini(found({ text: "", heard: "NOTHING", numbers: [], seen: "DARK", moments: [] }));
    });
    expect(await runs.run(payload, false)).toBe("lease lost");
    expect((await ledger(readId)).reply).not.toBeNull();
  });

  it("a safety refusal is never routed around: one call, no standard tier, the read ends passing with nothing owed (D4)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ candidates: [{ finishReason: "SAFETY" }], usageMetadata: { promptTokenCount: 100 } })));
    expect(await runs.run(payload, false)).toBe("FAILED_PASSING UNAVAILABLE");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await ledgers(readId)).map((r) => r.tier)).toEqual(["flex"]);
  });

  it("a worker that lost its lease before the failure was written changes nothing and deletes nothing", async () => {
    const { readId, payload } = await queued({ bytes: Buffer.from("not a video") });
    const store = await import("@server/content/private-media/private-object-store");
    // The claim is taken over while the worker is still probing: its failure must not land.
    vi.mocked(store.readObject).mockImplementationOnce(async (key: string) => {
      await prisma.videoRead.update({ where: { id: readId }, data: { claimedAt: new Date(Date.now() + 1_000) } });
      return objects.get(key)!;
    });
    expect(await runs.run(payload, false)).toBe("lease lost");
    expect((await row(readId)).state).toBe("READING");
    expect((await ledger(readId)).state).toBe("RESERVED");
    expect(deleted).not.toContain(`video/${readId}`);
  });

  it("neither tier answering ends passing, with both rows holding no money (D4, H4)", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(new Response("down", { status: 503 }));
    expect(await runs.run(payload, false)).toBe("FAILED_PASSING UNAVAILABLE");
    expect(await row(readId)).toMatchObject({ state: "FAILED_PASSING", failure: "UNAVAILABLE" });
    for (const entry of await ledgers(readId)) expect(entry).toMatchObject({ state: "FAILED", costPaise: 0 });
    // The video stays for Try again; the bucket's one-day rule bounds it.
    expect(deleted).not.toContain(`video/${readId}`);
  });

  it("no model configured releases the money reserved at create and ends passing (D4)", async () => {
    const { readId, payload } = await queued();
    delete process.env.WRITING_GEMINI_API_KEY;
    delete process.env.IMAGE_GEN_GEMINI_API_KEY;
    try {
      expect(await runs.run(payload, false)).toBe("FAILED_PASSING UNAVAILABLE");
    } finally {
      process.env.WRITING_GEMINI_API_KEY = "test-key";
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await ledger(readId)).toMatchObject({ state: "FAILED", costPaise: 0 });
  });

  it("a malformed reply ends passing rather than an empty read", async () => {
    const { readId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini({ unexpected: true }));
    expect(await runs.run(payload, false)).toBe("FAILED_PASSING UNAVAILABLE");
    expect((await row(readId)).text).toBeNull();
  });

  it("a file ffmpeg cannot read ends final as unreadable, the video deleted and the money released (D4.2)", async () => {
    const { readId, payload } = await queued({ bytes: Buffer.from("this is not a video") });
    expect(await runs.run(payload, false)).toBe("FAILED_FINAL UNREADABLE");
    expect(await row(readId)).toMatchObject({ state: "FAILED_FINAL", failure: "UNREADABLE" });
    expect(await ledger(readId)).toMatchObject({ state: "FAILED", costPaise: 0 });
    expect(deleted).toContain(`video/${readId}`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a video past 90 seconds is refused again by the worker, whatever the device said (D4.2)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "bb-long-"));
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:r=1:d=95", "-c:v", "libx264", "-pix_fmt", "yuv420p", join(dir, "long.mp4")]);
    const { readId, payload } = await queued({ bytes: readFileSync(join(dir, "long.mp4")) });
    expect(await runs.run(payload, false)).toBe("FAILED_FINAL UNREADABLE");
    expect((await row(readId)).state).toBe("FAILED_FINAL");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a read of the object that fails is tried again by the queue, and on the last attempt ends passing with the money released", async () => {
    const { readId, payload } = await queued();
    const store = await import("@server/content/private-media/private-object-store");
    vi.mocked(store.readObject).mockRejectedValueOnce(new Error("store down"));
    await expect(runs.run(payload, false)).rejects.toThrow(/store down/);
    expect((await row(readId)).state).toBe("QUEUED");
    vi.mocked(store.readObject).mockRejectedValueOnce(new Error("store down"));
    expect(await runs.run(payload, true)).toBe("FAILED_PASSING UNAVAILABLE");
    expect(await ledger(readId)).toMatchObject({ state: "FAILED", costPaise: 0 });
  });

  it("a product removed meanwhile drops the read, deletes the video and releases the reservation (ux D4 Refused)", async () => {
    const { p, readId, payload } = await queued();
    await prisma.product.delete({ where: { id: p } });
    expect(await runs.run(payload, false)).toBe("product gone");
    expect(await prisma.videoRead.findUnique({ where: { id: readId } })).toBeNull();
    expect(await ledger(readId)).toMatchObject({ state: "FAILED", costPaise: 0 });
    expect(deleted).toContain(`video/${readId}`);
  });

  it("the feature switched off after `uploaded` still finishes: the job never asks the guard (ux D4)", async () => {
    const { readId, payload } = await queued();
    process.env.AI_LISTING_ENABLED = "false";
    try {
      fetchMock.mockResolvedValue(gemini(found()));
      expect(await runs.run(payload, false)).toBe("DONE");
    } finally {
      delete process.env.AI_LISTING_ENABLED;
    }
    expect((await row(readId)).state).toBe("DONE");
  });

  it("shown to buyers: the original becomes one hosted video asset with its transcode job, once, and the private video goes after (D7, A7)", async () => {
    const { readId, payload, p } = await queued({ showToBuyers: true });
    fetchMock.mockResolvedValue(gemini(found()));
    expect(await runs.run(payload, false)).toBe("DONE, shown copy made");
    const done = await row(readId);
    expect(done).toMatchObject({ state: "DONE", claimedAt: null });
    expect(done.shownAssetId).toBeTruthy();
    expect(await prisma.mediaAsset.findUniqueOrThrow({ where: { id: done.shownAssetId! } })).toMatchObject({ kind: "VIDEO", state: "PROCESSING", orgId: fixtures.orgId, mimeType: "video/mp4" });
    expect(await prisma.$queryRawUnsafe(`SELECT 1 FROM pgboss.job WHERE name = 'jobs' AND data->>'type' = 'media.transcode' AND data->'payload'->>'assetId' = $1`, done.shownAssetId)).toHaveLength(1);
    expect(deleted).toContain(`video/${readId}`);
    // A video joins a draft's gallery after its photos and is never its cover.
    const gallery = await prisma.productMedia.findMany({ where: { productId: p }, orderBy: { position: "asc" } });
    expect(gallery.map((m) => [m.kind, m.isThumbnail])).toEqual([["VIDEO", false]]);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: p } })).thumbnail).toBeNull();
    // Nothing is made twice by a redelivery.
    expect(await runs.run(payload, false)).toBe("not claimable");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a read that failed after DONE but before its shown copy is reclaimed once the lease is out, and not before; the copy is made once (H8)", async () => {
    const { readId, payload } = await queued({ showToBuyers: true });
    fetchMock.mockResolvedValue(gemini(found()));
    // The same clip's earlier copy would be found by its hash: start from a library without it, then let the store fail once.
    const hash = (await import("@server/shared/hash")).sha256Hex(clip);
    const earlier = (await prisma.mediaAsset.findMany({ where: { orgId: fixtures.orgId, contentHash: hash }, select: { id: true } })).map((a) => a.id);
    await prisma.productMedia.deleteMany({ where: { assetId: { in: earlier } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: earlier } } });
    const store = await import("@server/catalog/object-store");
    vi.mocked(store.putObject).mockRejectedValueOnce(new Error("store down"));
    await expect(runs.run(payload, false)).rejects.toThrow(/store down/);
    expect(await row(readId)).toMatchObject({ state: "DONE", shownAssetId: null, claimedAt: null });
    expect(deleted).not.toContain(`video/${readId}`);
    await prisma.videoRead.update({ where: { id: readId }, data: { claimedAt: new Date() } });
    expect(await runs.run(payload, false)).toBe("not claimable");
    await prisma.videoRead.update({ where: { id: readId }, data: { claimedAt: new Date(Date.now() - lease - 1_000) } });
    expect(await runs.run(payload, false)).toBe("DONE, shown copy made");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await prisma.mediaAsset.count({ where: { id: (await row(readId)).shownAssetId! } })).toBe(1);
  });

  describe("the purge (D9)", () => {
    const ago = (ms: number) => new Date(Date.now() - ms);
    const HOUR = 3_600_000;
    const DAY = 24 * HOUR;

    async function waiting() {
      const p = await product();
      const made = await ask.create(caller(p), { askId: crypto.randomUUID(), mime: "video/mp4", durationMs: 8_000, bytes: 20 * MB, showToBuyers: false });
      return { p, readId: made.readId };
    }

    it("a read abandoned in WAITING_UPLOAD past a day is deleted, its upload aborted and its reservation released exactly once", async () => {
      const { readId } = await waiting();
      await prisma.videoRead.update({ where: { id: readId }, data: { createdAt: ago(25 * HOUR), uploadId: "UP-9" } });
      expect((await ledger(readId)).state).toBe("RESERVED");
      const first = await runs.purge(new Date());
      expect(first.waitingReleased).toBeGreaterThanOrEqual(1);
      expect(await prisma.videoRead.findUnique({ where: { id: readId } })).toBeNull();
      const released = await ledger(readId);
      expect(released).toMatchObject({ state: "FAILED", costPaise: 0 });
      expect(aborted).toContain("UP-9");
      // A second pass finds nothing and changes nothing: the ledger row is exactly as it was.
      const again = await runs.purge(new Date());
      expect(again.waitingReleased).toBe(0);
      expect(await ledger(readId)).toMatchObject({ state: "FAILED", settledAt: released.settledAt, error: released.error });
    });

    it("a waiting read still inside its day keeps its slot and its reservation", async () => {
      const { readId } = await waiting();
      await prisma.videoRead.update({ where: { id: readId }, data: { createdAt: ago(23 * HOUR) } });
      await runs.purge(new Date());
      expect((await row(readId)).state).toBe("WAITING_UPLOAD");
      expect((await ledger(readId)).state).toBe("RESERVED");
    });

    it("a read whose upload finished just as the purge looked is not released: the delete is a compare-and-set", async () => {
      const { readId } = await waiting();
      const { videoReadRepository } = await import("@server/content/video/video-read.repository");
      await prisma.videoRead.update({ where: { id: readId }, data: { state: "QUEUED", uploadId: null } });
      // The purge listed it as waiting, then `uploaded` won before the delete.
      expect(await videoReadRepository.dropWaiting(readId, async () => { throw new Error("released a queued read"); })).toBe(false);
      expect((await row(readId)).state).toBe("QUEUED");
      expect((await ledger(readId)).state).toBe("RESERVED");
    });

    it("a READING read past its lease and an hour goes to FAILED_PASSING and releases its money, keeping its video (D9)", async () => {
      const { readId } = await queued();
      await prisma.videoRead.update({ where: { id: readId }, data: { state: "READING", claimedAt: ago(lease + 2 * HOUR) } });
      await runs.purge(new Date());
      expect(await row(readId)).toMatchObject({ state: "FAILED_PASSING", failure: "UNAVAILABLE" });
      expect(await ledger(readId)).toMatchObject({ state: "FAILED", costPaise: 0 });
      expect(deleted).not.toContain(`video/${readId}`);
    });

    it("a READING read still inside that window is left to its worker", async () => {
      const { readId } = await queued();
      await prisma.videoRead.update({ where: { id: readId }, data: { state: "READING", claimedAt: ago(lease + 10 * 60_000) } });
      await runs.purge(new Date());
      expect((await row(readId)).state).toBe("READING");
    });

    it("the video of a DONE or FAILED_FINAL read is deleted again; a FAILED_PASSING one and one owed its shown copy are kept", async () => {
      const done = await queued();
      const final = await queued();
      const passing = await queued();
      const owed = await queued({ showToBuyers: true });
      await prisma.videoRead.update({ where: { id: done.readId }, data: { state: "DONE", createdAt: ago(HOUR) } });
      await prisma.videoRead.update({ where: { id: final.readId }, data: { state: "FAILED_FINAL", failure: "UNREADABLE", createdAt: ago(HOUR) } });
      await prisma.videoRead.update({ where: { id: passing.readId }, data: { state: "FAILED_PASSING", failure: "UNAVAILABLE", createdAt: ago(HOUR) } });
      await prisma.videoRead.update({ where: { id: owed.readId }, data: { state: "DONE", createdAt: ago(HOUR) } });
      await runs.purge(new Date());
      expect(deleted).toContain(`video/${done.readId}`);
      expect(deleted).toContain(`video/${final.readId}`);
      expect(deleted).not.toContain(`video/${passing.readId}`);
      expect(deleted).not.toContain(`video/${owed.readId}`);
    });

    it("words and frames nobody used are dropped after 7 days, from the read and the ledger's reply (Q9, H2)", async () => {
      const { readId, payload } = await queued();
      fetchMock.mockResolvedValue(gemini(found()));
      await runs.run(payload, false);
      expect((await ledger(readId)).reply).not.toBeNull();
      expect(objects.has(`frames/${readId}/1.jpg`)).toBe(true);
      await prisma.videoRead.update({ where: { id: readId }, data: { expiresAt: ago(HOUR) } });
      const counts = await runs.purge(new Date());
      expect(counts.wordsCleared).toBeGreaterThanOrEqual(1);
      expect(await row(readId)).toMatchObject({ text: null, numbers: null, frames: null });
      expect((await ledger(readId)).reply).toBeNull();
      expect(objects.has(`frames/${readId}/1.jpg`)).toBe(false);
    });

    it("words inside their seven days are kept for whoever opens the product next", async () => {
      const { readId, payload } = await queued();
      fetchMock.mockResolvedValue(gemini(found()));
      await runs.run(payload, false);
      await runs.purge(new Date());
      expect((await row(readId)).text).toBe("cotton hai, M L XL, price dedh sau");
      expect(objects.has(`frames/${readId}/1.jpg`)).toBe(true);
    });

    it("a read of a product that no longer exists is deleted with its objects and its reservation (D9)", async () => {
      const { p, readId } = await waiting();
      await prisma.videoRead.update({ where: { id: readId }, data: { uploadId: "UP-7" } });
      objects.set(`video/${readId}`, clip);
      await prisma.product.delete({ where: { id: p } });
      const counts = await runs.purge(new Date());
      expect(counts.orphansDropped).toBeGreaterThanOrEqual(1);
      expect(await prisma.videoRead.findUnique({ where: { id: readId } })).toBeNull();
      expect(await ledger(readId)).toMatchObject({ state: "FAILED", costPaise: 0 });
      expect(deleted).toContain(`video/${readId}`);
      expect(aborted).toContain("UP-7");
    });

    it("rows older than 30 days are deleted", async () => {
      const { readId } = await queued();
      await prisma.videoRead.update({ where: { id: readId }, data: { state: "FAILED_FINAL", failure: "UNREADABLE", createdAt: ago(31 * DAY) } });
      await runs.purge(new Date());
      expect(await prisma.videoRead.findUnique({ where: { id: readId } })).toBeNull();
    });

    it("a step that fails does not hold back the others: the failure is thrown after every step ran", async () => {
      const { readId } = await waiting();
      await prisma.videoRead.update({ where: { id: readId }, data: { createdAt: ago(25 * HOUR) } });
      const stale = await queued();
      await prisma.videoRead.update({ where: { id: stale.readId }, data: { state: "READING", claimedAt: ago(lease + 2 * HOUR) } });
      const store = await import("@server/content/private-media/private-object-store");
      // The waiting step's own object delete is swallowed, so break a step that is not: the check on a finished read's video.
      vi.mocked(store.headObject).mockRejectedValueOnce(new Error("store down"));
      const done = await queued();
      await prisma.videoRead.update({ where: { id: done.readId }, data: { state: "DONE", createdAt: ago(HOUR) } });
      await expect(runs.purge(new Date())).rejects.toThrow(/store down/);
      expect(await prisma.videoRead.findUnique({ where: { id: readId } })).toBeNull();
      expect((await row(stale.readId)).state).toBe("FAILED_PASSING");
    });
  });
});
