/**
 * voice-input U2 against the real schema; the private store, the day's rate and the model's `fetch` are stubbed (no network, no
 * bucket, no key): a stubbed transcript lands DONE and the recording is deleted with no media asset (A2, A6); a redelivery pays
 * once; a job that died after its claim is taken over after the lease (H4); "nothing heard" ends final with the object gone
 * (A10); contacts are marked and the words stay as said (A7); a refusal leaves a passing failure; the purge releases and
 * deletes what outlived its use (D5, D6, H1).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

const head = vi.fn();
const del = vi.fn(async (_key: string) => undefined);
const read = vi.fn(async (_key: string) => Buffer.from("fake-audio"));
vi.mock("@server/content/voice/voice-object-store", () => ({
  presignVoiceUpload: vi.fn(async (key: string) => `https://voice.test/${key}`),
  headVoice: (key: string) => head(key),
  deleteVoice: (key: string) => del(key),
  readVoice: (key: string) => read(key),
}));
vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 9_500 })),
}));

const BODY = { box: "NOTES" as const, mime: "audio/webm", durationMs: 40_000, bytes: 300_000 };
const said = (over: Record<string, unknown> = {}) => ({ text: "ek kurta, price dedh sau", language: "HINGLISH", heard: "SPEECH", numbers: [{ kind: "price", amount: "150", unit: null, perSet: null }], ...over });
const gemini = (reply: unknown) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1_500, candidatesTokenCount: 80, thoughtsTokenCount: 20 } }));

describe.skipIf(!isDisposableDb)("writing a note out and clearing it (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let voice: typeof import("@server/content/voice/voice.service").voiceService;
  let runs: typeof import("@server/content/voice/voice-run.service").voiceRunService;
  let lease: number;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const fetchMock = vi.fn();
  const productIds: string[] = [];
  const stamp = Date.now().toString(36);
  const savedKey = process.env.WRITING_GEMINI_API_KEY;
  const startedAt = new Date();

  const caller = (productId: string) => ({ orgId: fixtures.orgId, userId: fixtures.userId, productId });
  async function product() {
    const made = await products.createDraft(fixtures.orgId, { name: `vt-${stamp}-${productIds.length}` } as never, { userId: fixtures.userId, team: false });
    productIds.push(made.id);
    return made.id;
  }
  /** A note created and uploaded, so it is QUEUED with its job enqueued. */
  async function queued(mime = "audio/webm") {
    const p = await product();
    const { noteId } = await voice.create(caller(p), { ...BODY, mime });
    head.mockResolvedValue({ contentLength: 300_000, contentType: mime });
    await voice.uploaded(caller(p), noteId);
    return { p, noteId, payload: { orgId: fixtures.orgId, productId: p, noteId } };
  }
  const row = (id: string) => prisma.voiceNote.findUniqueOrThrow({ where: { id } });
  const ledger = (id: string) => prisma.writing.findFirstOrThrow({ where: { subjectKey: `voice:${id}` } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ voiceService: voice } = await import("@server/content/voice/voice.service"));
    ({ voiceRunService: runs } = await import("@server/content/voice/voice-run.service"));
    lease = (await import("@server/content/voice/voice-run.service")).VOICE_LEASE_MS;
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    fixtures = await ensureFixtures();
    await grantAllFeatures([fixtures.orgId, fixtures.otherOrgId]);
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
  });
  beforeEach(() => {
    head.mockReset();
    del.mockClear();
    read.mockClear();
    fetchMock.mockReset();
  });
  afterAll(async () => {
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    if (!prisma) return;
    const ids = (await prisma.voiceNote.findMany({ where: { productId: { in: productIds } }, select: { id: true } })).map((n) => n.id);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE name = 'jobs' AND data->'payload'->>'noteId' = ANY($1)`, ids);
    // Rows the purge deleted took their note with them but not their ledger row: a leftover reservation would count against the shared shop.
    await prisma.writing.deleteMany({ where: { OR: [{ subjectKey: { in: ids.map((id) => `voice:${id}`) } }, { purpose: "voice_transcribe", orgId: fixtures.orgId, createdAt: { gte: startedAt } }] } });
    await prisma.voiceNote.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  });

  it("a stubbed transcript lands DONE on the reserved row, the recording is deleted and no media asset exists (spec A2, A5, A6)", async () => {
    const assets = await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId } });
    const { noteId, payload } = await queued();
    const reserved = await ledger(noteId);
    fetchMock.mockResolvedValue(gemini(said()));
    expect(await runs.run(payload, false)).toBe("DONE");
    expect(await row(noteId)).toMatchObject({ state: "DONE", text: "ek kurta, price dedh sau", partial: false, contactHeard: false, claimedAt: expect.any(Date) });
    expect((await row(noteId)).numbers).toEqual([{ kind: "price", amount: "150", unit: null, perSet: null }]);
    const settled = await ledger(noteId);
    expect(settled.id).toBe(reserved.id);
    expect(settled).toMatchObject({ state: "DONE", purpose: "voice_transcribe", tier: "standard", inputTokens: 1_500 });
    expect(settled.costPaise).toBeGreaterThan(0);
    expect(settled.costPaise).toBeLessThanOrEqual(reserved.reservedPaise);
    expect(del).toHaveBeenCalledWith(`voice/${noteId}`);
    expect(await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId } })).toBe(assets);
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as { contents: [{ parts: Array<{ inlineData?: { mimeType: string } }> }] };
    expect(body.contents[0].parts.at(-1)?.inlineData?.mimeType).toBe("audio/webm");
  });

  it("an MP4 note is sent declared as audio/m4a (D4)", async () => {
    const { payload } = await queued("audio/mp4");
    fetchMock.mockResolvedValue(gemini(said()));
    await runs.run(payload, false);
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as { contents: [{ parts: Array<{ inlineData?: { mimeType: string } }> }] };
    expect(body.contents[0].parts.at(-1)?.inlineData?.mimeType).toBe("audio/m4a");
  });

  it("a redelivered job pays once: the second finds the note past writing and calls nothing (H4)", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(said()));
    await runs.run(payload, false);
    const cost = (await ledger(noteId)).costPaise;
    expect(await runs.run(payload, false)).toBe("not claimable");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await ledger(noteId)).costPaise).toBe(cost);
  });

  it("two workers claiming at once: one writes, the other leaves it (H4)", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(said()));
    const outcomes = await Promise.all([runs.run(payload, false), runs.run(payload, false)]);
    expect(outcomes.sort()).toEqual(["DONE", "not claimable"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await row(noteId)).state).toBe("DONE");
  });

  it("a job that died after its claim is held for the lease, then taken over and settles the same row (H4)", async () => {
    const { noteId, payload } = await queued();
    await prisma.voiceNote.update({ where: { id: noteId }, data: { state: "WRITING", claimedAt: new Date() } });
    expect(await runs.run(payload, false)).toBe("not claimable");
    await prisma.voiceNote.update({ where: { id: noteId }, data: { claimedAt: new Date(Date.now() - lease - 1_000) } });
    fetchMock.mockResolvedValue(gemini(said()));
    expect(await runs.run(payload, false)).toBe("DONE");
    expect((await ledger(noteId)).state).toBe("DONE");
  });

  it("a worker that lost its lease writes nothing over the one that took the note", async () => {
    const { noteId, payload } = await queued();
    // The slow call returns after another worker took the note over.
    fetchMock.mockImplementation(async () => {
      await prisma.voiceNote.update({ where: { id: noteId }, data: { claimedAt: new Date(Date.now() + 1_000) } });
      return gemini(said());
    });
    expect(await runs.run(payload, false)).toBe("lease lost");
    expect(await row(noteId)).toMatchObject({ state: "WRITING", text: null });
    expect(del).not.toHaveBeenCalled();
  });

  it("a worker that lost its lease on a nothing-heard note deletes no recording and clears no reply (review)", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockImplementation(async () => {
      await prisma.voiceNote.update({ where: { id: noteId }, data: { claimedAt: new Date(Date.now() + 1_000) } });
      return gemini(said({ text: "", heard: "NOTHING", numbers: [] }));
    });
    expect(await runs.run(payload, false)).toBe("lease lost");
    expect(del).not.toHaveBeenCalled();
    expect((await row(noteId)).state).toBe("WRITING");
  });

  it("nothing heard ends final, the object is deleted and nothing of it stays in the ledger (spec A10)", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(said({ text: "", heard: "NOTHING", numbers: [] })));
    expect(await runs.run(payload, false)).toBe("FAILED_FINAL NOTHING_HEARD");
    expect(await row(noteId)).toMatchObject({ state: "FAILED_FINAL", failure: "NOTHING_HEARD", text: null });
    expect(del).toHaveBeenCalledWith(`voice/${noteId}`);
    expect((await ledger(noteId)).reply).toBeNull();
  });

  it("noise only ends final as too noisy", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(said({ text: "", heard: "NOISE", numbers: [] })));
    await runs.run(payload, false);
    expect(await row(noteId)).toMatchObject({ state: "FAILED_FINAL", failure: "TOO_NOISY" });
  });

  it("a partly heard note lands DONE marked partial (V4 Partial)", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(said({ heard: "PARTIAL" })));
    await runs.run(payload, false);
    expect(await row(noteId)).toMatchObject({ state: "DONE", partial: true });
  });

  it("a phone number is marked and the words stay as said; the ledger flags it (spec A7; Q13)", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini(said({ text: "call 98765 43210 about the kurta", numbers: [] })));
    await runs.run(payload, false);
    expect(await row(noteId)).toMatchObject({ state: "DONE", text: "call 98765 43210 about the kurta", contactHeard: true });
    expect((await ledger(noteId)).contactStripped).toBe(true);
  });

  it("the provider being unavailable ends a passing failure, the object is deleted and the money is released (Q14)", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockResolvedValue(new Response("down", { status: 503 }));
    expect(await runs.run(payload, false)).toBe("FAILED_PASSING UNAVAILABLE");
    expect(await row(noteId)).toMatchObject({ state: "FAILED_PASSING", failure: "UNAVAILABLE" });
    expect(await ledger(noteId)).toMatchObject({ state: "FAILED", costPaise: 0 });
    expect(del).toHaveBeenCalledWith(`voice/${noteId}`);
  });

  it("no model configured ends the note passing and releases the money it reserved at create (D5)", async () => {
    const { noteId, payload } = await queued();
    delete process.env.WRITING_GEMINI_API_KEY;
    delete process.env.IMAGE_GEN_GEMINI_API_KEY;
    try {
      expect(await runs.run(payload, false)).toBe("FAILED_PASSING UNAVAILABLE");
    } finally {
      process.env.WRITING_GEMINI_API_KEY = "test-key";
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await ledger(noteId)).toMatchObject({ state: "FAILED", costPaise: 0 });
  });

  it("a malformed reply ends a passing failure rather than an empty note", async () => {
    const { noteId, payload } = await queued();
    fetchMock.mockResolvedValue(gemini({ unexpected: true }));
    expect(await runs.run(payload, false)).toBe("FAILED_PASSING UNAVAILABLE");
    expect((await row(noteId)).text).toBeNull();
  });

  it("a read of the object that fails is tried again by the queue, and on the last attempt ends passing with the money released", async () => {
    const { noteId, payload } = await queued();
    read.mockRejectedValueOnce(new Error("store down"));
    await expect(runs.run(payload, false)).rejects.toThrow(/store down/);
    expect((await row(noteId)).state).toBe("QUEUED");
    read.mockRejectedValueOnce(new Error("store down"));
    expect(await runs.run(payload, true)).toBe("FAILED_PASSING UNAVAILABLE");
    expect(await ledger(noteId)).toMatchObject({ state: "FAILED", costPaise: 0 });
  });

  it("the feature switched off after `uploaded` still lets the words land: the job never asks the guard (ux V3)", async () => {
    const { noteId, payload } = await queued();
    process.env.AI_LISTING_ENABLED = "false";
    try {
      fetchMock.mockResolvedValue(gemini(said()));
      expect(await runs.run(payload, false)).toBe("DONE");
    } finally {
      delete process.env.AI_LISTING_ENABLED;
    }
    expect((await row(noteId)).state).toBe("DONE");
  });

  it("two notes on one product are two keys, each its own row (D4)", async () => {
    const p = await product();
    head.mockResolvedValue({ contentLength: 300_000, contentType: "audio/webm" });
    const a = await voice.create(caller(p), BODY);
    await voice.uploaded(caller(p), a.noteId);
    await prisma.voiceNote.update({ where: { id: a.noteId }, data: { state: "FAILED_PASSING", failure: "UNAVAILABLE" } });
    const b = await voice.create(caller(p), BODY);
    expect((await ledger(a.noteId)).idempotencyKey).not.toBe((await ledger(b.noteId)).idempotencyKey);
  });

  describe("the purge (D5, D6, H1)", () => {
    const ago = (ms: number) => new Date(Date.now() - ms);
    const HOUR = 3_600_000;
    const DAY = 24 * HOUR;

    it("a note left WAITING_UPLOAD past its link is deleted with its object, and its reservation released (D5)", async () => {
      const p = await product();
      const { noteId } = await voice.create(caller(p), BODY);
      await prisma.voiceNote.update({ where: { id: noteId }, data: { createdAt: ago(11 * 60_000) } });
      const counts = await runs.purge(new Date());
      expect(counts.waitingReleased).toBeGreaterThanOrEqual(1);
      expect(await prisma.voiceNote.findUnique({ where: { id: noteId } })).toBeNull();
      expect(await ledger(noteId)).toMatchObject({ state: "FAILED", costPaise: 0 });
      expect(del).toHaveBeenCalledWith(`voice/${noteId}`);
    });

    it("a note whose link is still good is left alone", async () => {
      const p = await product();
      const { noteId } = await voice.create(caller(p), BODY);
      await runs.purge(new Date());
      expect((await row(noteId)).state).toBe("WAITING_UPLOAD");
      expect((await ledger(noteId)).state).toBe("RESERVED");
    });

    it("a WRITING note past its lease and an hour goes to FAILED_PASSING and releases its money (D6)", async () => {
      const { noteId } = await queued();
      await prisma.voiceNote.update({ where: { id: noteId }, data: { state: "WRITING", claimedAt: ago(lease + 2 * HOUR) } });
      await runs.purge(new Date());
      expect(await row(noteId)).toMatchObject({ state: "FAILED_PASSING", failure: "UNAVAILABLE" });
      expect(await ledger(noteId)).toMatchObject({ state: "FAILED", costPaise: 0 });
    });

    it("a WRITING note still inside that window is left to its worker", async () => {
      const { noteId } = await queued();
      await prisma.voiceNote.update({ where: { id: noteId }, data: { state: "WRITING", claimedAt: ago(lease + 10 * 60_000) } });
      await runs.purge(new Date());
      expect((await row(noteId)).state).toBe("WRITING");
    });

    it("words nobody received are dropped after 7 days, from the note and the ledger (Q17, H1)", async () => {
      const { noteId, payload } = await queued();
      fetchMock.mockResolvedValue(gemini(said()));
      await runs.run(payload, false);
      expect((await ledger(noteId)).reply).not.toBeNull();
      await prisma.voiceNote.update({ where: { id: noteId }, data: { createdAt: ago(8 * DAY) } });
      await runs.purge(new Date());
      expect(await row(noteId)).toMatchObject({ text: null, numbers: null });
      expect((await row(noteId)).deliveredAt).not.toBeNull();
      expect((await ledger(noteId)).reply).toBeNull();
    });

    it("words younger than 7 days are kept for whoever opens the product next (Q17)", async () => {
      const { noteId, payload } = await queued();
      fetchMock.mockResolvedValue(gemini(said()));
      await runs.run(payload, false);
      await prisma.voiceNote.update({ where: { id: noteId }, data: { createdAt: ago(6 * DAY) } });
      await runs.purge(new Date());
      expect((await row(noteId)).text).toBe("ek kurta, price dedh sau");
    });

    it("words that outlived their delivery are cleared, ledger reply too (H1)", async () => {
      const { noteId, payload } = await queued();
      fetchMock.mockResolvedValue(gemini(said()));
      await runs.run(payload, false);
      await prisma.voiceNote.update({ where: { id: noteId }, data: { deliveredAt: new Date() } });
      await runs.purge(new Date());
      expect((await row(noteId)).text).toBeNull();
      expect((await ledger(noteId)).reply).toBeNull();
    });

    it("a recording of a finished note is deleted again once its link is spent, in case a reused signed link put it back (D1)", async () => {
      const { noteId, payload } = await queued();
      fetchMock.mockResolvedValue(gemini(said()));
      await runs.run(payload, false);
      del.mockClear();
      head.mockResolvedValue({ contentLength: 10, contentType: "audio/webm" });
      await prisma.voiceNote.update({ where: { id: noteId }, data: { createdAt: ago(HOUR) } });
      const counts = await runs.purge(new Date());
      expect(counts.recordingsDeleted).toBeGreaterThanOrEqual(1);
      expect(del).toHaveBeenCalledWith(`voice/${noteId}`);
    });

    it("a note still queued or writing keeps its recording when the purge runs (review)", async () => {
      const { noteId } = await queued();
      head.mockResolvedValue({ contentLength: 10, contentType: "audio/webm" });
      await prisma.voiceNote.update({ where: { id: noteId }, data: { createdAt: ago(HOUR) } });
      await runs.purge(new Date());
      expect(del).not.toHaveBeenCalledWith(`voice/${noteId}`);
      expect((await row(noteId)).state).toBe("QUEUED");
    });

    it("rows older than 30 days are deleted (D6)", async () => {
      const { noteId } = await queued();
      await prisma.voiceNote.update({ where: { id: noteId }, data: { state: "FAILED_FINAL", failure: "NOTHING_HEARD", createdAt: ago(31 * DAY) } });
      await runs.purge(new Date());
      expect(await prisma.voiceNote.findUnique({ where: { id: noteId } })).toBeNull();
    });
  });
});
