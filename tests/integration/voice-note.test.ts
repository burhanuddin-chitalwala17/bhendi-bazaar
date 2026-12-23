/**
 * voice-input U1 against the real schema, the private store and the day's rate stubbed: the create's refusals and its
 * reservation (A3, A11), the object's real size read at `uploaded` (H5), one job per note (D3), one key per note (D4), Try
 * again only after a passing failure (Q16), the words once to two racing devices and gone from the ledger too (D6), a
 * note of another shop as not found (H2), and the feature switched off after create still letting the note through (D5).
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

const adminId = vi.fn(async () => "admin-user");
vi.mock("@/lib/admin-auth", () => ({ requirePlatformAdminId: () => adminId(), requirePlatformAdmin: () => adminId() }));
const head = vi.fn();
const del = vi.fn(async (_key: string) => undefined);
vi.mock("@server/content/voice/voice-object-store", () => ({
  presignVoiceUpload: vi.fn(async (key: string, type: string) => `https://voice.test/${key}?type=${encodeURIComponent(type)}`),
  headVoice: (key: string) => head(key),
  deleteVoice: (key: string) => del(key),
  readVoice: vi.fn(),
}));
vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 9_500 })),
}));

const BODY = { box: "NOTES" as const, mime: "audio/webm", durationMs: 40_000, bytes: 300_000 };
const LIMIT_VARS = ["AI_LISTING_ENABLED", "SHOP_MONTHLY_PAISE"];

describe.skipIf(!isDisposableDb)("a voice note's server half (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let voice: typeof import("@server/content/voice/voice.service").voiceService;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const saved = Object.fromEntries(LIMIT_VARS.map((name) => [name, process.env[name]]));
  const productIds: string[] = [];
  const stamp = Date.now().toString(36);

  const caller = (productId: string, over: Partial<{ orgId: string; userId: string }> = {}) => ({ orgId: fixtures.orgId, userId: fixtures.userId, productId, ...over });
  async function product() {
    const made = await products.createDraft(fixtures.orgId, { name: `voice-${stamp}-${productIds.length}` } as never, { userId: fixtures.userId, team: false });
    productIds.push(made.id);
    return made.id;
  }
  const arrived = (bytes = 300_000, type = "audio/webm") => head.mockResolvedValue({ contentLength: bytes, contentType: type });
  const jobs = async (noteId: string) =>
    prisma.$queryRawUnsafe<{ priority: number; group_id: string | null }[]>(`SELECT priority, group_id FROM pgboss.job WHERE name = 'jobs' AND data->>'type' = 'content.voice-transcribe' AND data->'payload'->>'noteId' = $1`, noteId);
  const row = (id: string) => prisma.voiceNote.findUniqueOrThrow({ where: { id } });
  const ledger = (id: string) => prisma.writing.findFirstOrThrow({ where: { subjectKey: `voice:${id}` } });
  const refusedWith = async (promise: Promise<unknown>) => {
    const error = (await promise.then(() => null, (e: unknown) => e)) as { status?: number; details?: Array<{ path: string; message: string }> } | null;
    expect(error).not.toBeNull();
    return error!;
  };
  /** What the job (the next unit) leaves behind when it has written a note out. */
  async function writtenOut(id: string, text = "ek kurta, price dedh sau") {
    const note = await row(id);
    await prisma.voiceNote.update({ where: { id }, data: { state: "DONE", text, numbers: [{ kind: "price", amount: "150", unit: null, perSet: null }], contactHeard: false } });
    await prisma.writing.update({ where: { id: note.writingId! }, data: { state: "DONE", costPaise: 120, reply: { text } } });
  }

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ voiceService: voice } = await import("@server/content/voice/voice.service"));
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    fixtures = await ensureFixtures();
    await grantAllFeatures([fixtures.orgId, fixtures.otherOrgId]);
  });
  beforeEach(() => {
    head.mockReset();
    del.mockClear();
  });
  afterEach(() => {
    for (const name of LIMIT_VARS) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });
  afterAll(async () => {
    if (!prisma) return;
    const notes = await prisma.voiceNote.findMany({ where: { productId: { in: productIds } }, select: { id: true } });
    const ids = notes.map((n) => n.id);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE name = 'jobs' AND data->'payload'->>'noteId' = ANY($1)`, ids);
    await prisma.writing.deleteMany({ where: { subjectKey: { in: ids.map((id) => `voice:${id}`) } } });
    await prisma.voiceNote.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  });

  it("create reserves a Writing row at the worst case, hands out one signed link and no media asset exists (spec A6; D1, D5)", async () => {
    const p = await product();
    const assetsBefore = await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId } });
    const made = await voice.create(caller(p), BODY);
    expect(made).toMatchObject({ contentType: "audio/webm", expiresInSeconds: 600, maxBytes: 3 * 1024 * 1024 });
    expect(made.uploadUrl).toContain(`voice/${made.noteId}`);
    expect(await row(made.noteId)).toMatchObject({ state: "WAITING_UPLOAD", orgId: fixtures.orgId, userId: fixtures.userId, productId: p, box: "NOTES", mime: "audio/webm" });
    expect(await ledger(made.noteId)).toMatchObject({ state: "RESERVED", purpose: "voice_transcribe", tier: "standard", orgId: fixtures.orgId });
    expect((await ledger(made.noteId)).reservedPaise).toBeGreaterThan(100);
    expect(await prisma.mediaAsset.count({ where: { orgId: fixtures.orgId } })).toBe(assetsBefore);
  });

  it("create is refused, before any upload link, when the platform switch is off or the shop's money is spent (spec A3, A11)", async () => {
    const p = await product();
    process.env.AI_LISTING_ENABLED = "false";
    const off = await refusedWith(voice.create(caller(p), BODY));
    expect(off.status).toBe(429);
    expect(off.details?.[0]).toMatchObject({ message: "FEATURE_OFF" });
    delete process.env.AI_LISTING_ENABLED;
    process.env.SHOP_MONTHLY_PAISE = "1";
    const paused = await refusedWith(voice.create(caller(p), BODY));
    expect(paused.details?.[0]).toMatchObject({ message: "PAUSED" });
    expect(await prisma.voiceNote.count({ where: { productId: p } })).toBe(0);
  });

  it("create is refused for a shop without the AI listing feature, and for another shop's product (A11; H2)", async () => {
    const p = await product();
    expect((await refusedWith(voice.create(caller(p, { orgId: fixtures.otherOrgId }), BODY))).status).toBe(404);
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
    try {
      expect((await refusedWith(voice.create(caller(p), BODY))).status).toBe(403);
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId }, data: { enabled: true } });
    }
    expect(await prisma.voiceNote.count({ where: { productId: p } })).toBe(0);
  });

  it("uploaded refuses an object over 3 MB: it is deleted, the note ends TOO_LARGE and its reservation is released (H5)", async () => {
    const p = await product();
    const { noteId } = await voice.create(caller(p), BODY);
    arrived(3 * 1024 * 1024 + 1);
    const after = await voice.uploaded(caller(p), noteId);
    expect(after).toMatchObject({ state: "FAILED_FINAL", failure: "TOO_LARGE" });
    expect(del).toHaveBeenCalledWith(`voice/${noteId}`);
    expect(await ledger(noteId)).toMatchObject({ state: "FAILED", costPaise: 0 });
    expect(await jobs(noteId)).toHaveLength(0);
  });

  it("uploaded refuses an object of another type than was declared", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    arrived(300_000, "image/png");
    expect(await voice.uploaded(caller(p), noteId)).toMatchObject({ state: "FAILED_FINAL", failure: "TOO_LARGE" });
    expect(del).toHaveBeenCalled();
  });
  const voiceNoteFor = (p: string) => voice.create(caller(p), BODY);

  it("uploaded refuses an empty object: nothing to hear, deleted, reservation released (A10)", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    arrived(0);
    expect(await voice.uploaded(caller(p), noteId)).toMatchObject({ state: "FAILED_FINAL", failure: "NOTHING_HEARD" });
    expect(del).toHaveBeenCalledWith(`voice/${noteId}`);
    expect((await ledger(noteId)).costPaise).toBe(0);
  });

  it("uploaded before the bytes arrived is a conflict and leaves the note waiting", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    head.mockResolvedValue(null);
    expect((await refusedWith(voice.uploaded(caller(p), noteId))).status).toBe(409);
    expect((await row(noteId)).state).toBe("WAITING_UPLOAD");
  });

  it("uploaded queues the note and enqueues exactly one job, grouped by the shop; a second call enqueues none (D3, D4)", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    arrived(300_000, "audio/webm;codecs=opus");
    expect(await voice.uploaded(caller(p), noteId)).toMatchObject({ state: "QUEUED", failure: null });
    expect(await voice.uploaded(caller(p), noteId)).toMatchObject({ state: "QUEUED" });
    const queued = await jobs(noteId);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ priority: -5, group_id: fixtures.orgId });
    expect(del).not.toHaveBeenCalled();
  });

  it("two `uploaded` calls at once enqueue one job: the move to QUEUED is a compare-and-set (D3)", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    arrived();
    await Promise.all([voice.uploaded(caller(p), noteId), voice.uploaded(caller(p), noteId)]);
    expect(await jobs(noteId)).toHaveLength(1);
  });

  it("two notes on one product are two ledger keys, and a box waits for its note rather than doubling (D4; Q16)", async () => {
    const p = await product();
    const first = await voiceNoteFor(p);
    // Still able to answer: a second create in the same box is refused.
    expect((await refusedWith(voiceNoteFor(p))).status).toBe(409);
    // Another box is another note.
    const chat = await voice.create(caller(p), { ...BODY, box: "CHAT" });
    expect((await ledger(first.noteId)).idempotencyKey).not.toBe((await ledger(chat.noteId)).idempotencyKey);
  });

  it("Try again is offered only after a passing failure: a note that may still answer is waited for, a failed one is not (Q16)", async () => {
    const p = await product();
    const first = await voiceNoteFor(p);
    arrived();
    await voice.uploaded(caller(p), first.noteId);
    expect((await refusedWith(voiceNoteFor(p))).status).toBe(409);
    await prisma.voiceNote.update({ where: { id: first.noteId }, data: { state: "FAILED_PASSING", failure: "UNAVAILABLE" } });
    const retry = await voiceNoteFor(p);
    expect(retry.noteId).not.toBe(first.noteId);
    expect((await ledger(retry.noteId)).idempotencyKey).not.toBe((await ledger(first.noteId)).idempotencyKey);
  });

  it("a note whose link expired no longer holds its box (D5)", async () => {
    const p = await product();
    const stale = await voiceNoteFor(p);
    await prisma.voiceNote.update({ where: { id: stale.noteId }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } });
    expect((await voiceNoteFor(p)).noteId).not.toBe(stale.noteId);
  });

  it("state reads a note's state only, never its words, and another shop's note is not found (H2)", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    await writtenOut(noteId);
    const state = await voice.state(caller(p), noteId);
    expect(state).toEqual({ id: noteId, box: "NOTES", factKey: null, state: "DONE", failure: null });
    expect(JSON.stringify(state)).not.toContain("dedh");
    expect((await refusedWith(voice.state(caller(p, { orgId: fixtures.otherOrgId }), noteId))).status).toBe(404);
    expect((await refusedWith(voice.state(caller(await product()), noteId))).status).toBe(404);
  });

  it("delivered returns the words once to two racing devices, clears them and the ledger's reply (spec A2; D6, Q17)", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    expect((await refusedWith(voice.delivered(caller(p), noteId))).status).toBe(409);
    await writtenOut(noteId);
    const [a, b] = await Promise.all([voice.delivered(caller(p), noteId), voice.delivered(caller(p), noteId)]);
    const winners = [a, b].filter((r) => r.delivered);
    expect(winners).toHaveLength(1);
    expect(winners[0]).toMatchObject({ text: "ek kurta, price dedh sau", numbers: [{ kind: "price", amount: "150" }], partial: false });
    const losers = [a, b].filter((r) => !r.delivered);
    expect(losers[0]).toMatchObject({ text: null, numbers: [] });
    expect(await row(noteId)).toMatchObject({ text: null, numbers: null });
    expect((await row(noteId)).deliveredAt).not.toBeNull();
    const kept = await ledger(noteId);
    expect(kept.reply).toBeNull();
    expect(kept.costPaise).toBe(120);
    // A third ask, later, still gets nothing.
    expect((await voice.delivered(caller(p), noteId)).delivered).toBe(false);
  });

  it("undelivered words are found from another device of the shop, for that box only, and not once delivered (Q17)", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    await writtenOut(noteId);
    expect(await voice.undelivered(caller(p, { userId: "someone-else" }), "NOTES", null)).toEqual([expect.objectContaining({ id: noteId, state: "DONE" })]);
    expect(await voice.undelivered(caller(p), "CHAT", null)).toEqual([]);
    expect((await refusedWith(voice.undelivered(caller(p, { orgId: fixtures.otherOrgId }), "NOTES", null))).status).toBe(404);
    await voice.delivered(caller(p), noteId);
    expect(await voice.undelivered(caller(p), "NOTES", null)).toEqual([]);
  });

  it("the team's twins count against the product's own shop, honour its switch, and 404 an unknown product (D7)", async () => {
    const p = await product();
    const { POST } = await import("@/app/api/admin/products/[id]/voice-notes/route");
    const { POST: uploadedRoute } = await import("@/app/api/admin/products/[id]/voice-notes/[noteId]/uploaded/route");
    const { POST: deliveredRoute } = await import("@/app/api/admin/products/[id]/voice-notes/[noteId]/delivered/route");
    const req = (body?: unknown) => new Request("http://x", { method: "POST", body: body ? JSON.stringify(body) : undefined }) as never;
    const res = await POST(req(BODY), { params: Promise.resolve({ id: p }) });
    expect(res.status).toBe(201);
    const { noteId } = await res.json();
    expect(await row(noteId)).toMatchObject({ orgId: fixtures.orgId, userId: "admin-user" });
    expect((await ledger(noteId)).orgId).toBe(fixtures.orgId);
    arrived();
    const ctx = { params: Promise.resolve({ id: p, noteId }) };
    expect((await (await uploadedRoute(req(), ctx)).json()).state).toBe("QUEUED");
    await writtenOut(noteId);
    expect((await (await deliveredRoute(req(), ctx)).json()).delivered).toBe(true);
    expect((await POST(req(BODY), { params: Promise.resolve({ id: "no-such-product" }) })).status).toBe(404);
  });

  it("the feature switched off after create still lets the note through uploaded and delivered (D5; ux V3 Refused)", async () => {
    const p = await product();
    const { noteId } = await voiceNoteFor(p);
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
    try {
      arrived();
      expect((await voice.uploaded(caller(p), noteId)).state).toBe("QUEUED");
      await writtenOut(noteId);
      expect((await voice.delivered(caller(p), noteId)).delivered).toBe(true);
    } finally {
      await grantAllFeatures([fixtures.orgId]);
      await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId }, data: { enabled: true } });
    }
  });
});
