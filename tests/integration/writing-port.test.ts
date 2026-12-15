/**
 * The writing port's ledger against the real schema (ai-listing-assist trd D2–D4, D8): a row is
 * reserved at the call's worst case before the call, settled from the usage the reply reports, a
 * settled row replays without a call, and a call we stopped waiting for keeps its reservation as its
 * cost. The provider, the photos and the day's rate are stubbed; nothing reaches a network or a bucket.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isDisposableDb } from "../helpers/test-db";

vi.mock("@server/catalog/media-asset.service", () => ({
  mediaAssetService: { readImageForModel: vi.fn(async () => ({ bytes: Buffer.from("photo"), mimeType: "image/webp" })) },
}));
vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 9_500 })),
}));

const REPLY = { name: "Blue cotton kurta", description: "A blue kurta. Call 9876543210.", keyFeatures: ["Cotton"], categoryId: "leaf-kurtas" };
const gemini = (text: string, finishReason = "STOP") =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] }, finishReason }],
      usageMetadata: { promptTokenCount: 4_000, candidatesTokenCount: 200, thoughtsTokenCount: 300 },
    }),
  );

describe.skipIf(!isDisposableDb)("the writing port's ledger (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let port: typeof import("@server/content/writing/port").writingPort;
  let types: typeof import("@server/content/writing/writing.types");
  const stamp = Date.now().toString(36);
  const orgId = `writing-test-org-${stamp}`;
  const fetchMock = vi.fn();
  let attempt = 0;
  const savedKey = process.env.WRITING_GEMINI_API_KEY;

  const request = () => ({
    purpose: types.WRITING_PURPOSE.LISTING_SUGGEST,
    orgId,
    subjectKey: `product:${stamp}`,
    attempt: ++attempt,
    input: { notes: "cotton kurta", categories: [{ id: "leaf-kurtas", path: "Women > Kurtas" }] },
    imageAssetIds: ["asset-1", "asset-2"],
  });
  // Every row read here was written by this suite.
  const row = async (id: string) => {
    const found = await prisma.writing.findUnique({ where: { id } });
    if (!found) throw new Error(`Writing ${id} is gone`);
    return found;
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ writingPort: port } = await import("@server/content/writing/port"));
    types = await import("@server/content/writing/writing.types");
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
  });
  beforeEach(() => fetchMock.mockReset());
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    await prisma.writing.deleteMany({ where: { orgId } });
  });

  it("reserves the worst case, then settles at the reported usage, stripped and parsed (trd D2, D4, D5)", async () => {
    const prepared = await port.prepare(request(), new Date("2027-01-02T00:00:00Z"));
    const reservation = await port.reserve(prepared);
    const { row: reserved, created } = reservation;
    expect(created).toBe(true);
    expect(reserved.state).toBe("RESERVED");
    // Two photos, a short prompt and 3,072 tokens out at 2027 prices and ₹95: a few rupees at most.
    expect(reserved.reservedPaise).toBeGreaterThan(100);
    expect(reserved.reservedPaise).toBeLessThan(400);

    fetchMock.mockResolvedValueOnce(gemini(JSON.stringify(REPLY)));
    const result = await port.run(prepared, reservation, new AbortController().signal);
    expect(result).toMatchObject({ replayed: false, contactStripped: true, droppedFields: [] });
    expect(result.reply.description).toBe("A blue kurta. Call.");

    const settled = await row(reserved.id);
    expect(settled).toMatchObject({ state: "DONE", modelId: "gemini-3.8-flash", inputTokens: 4_000, outputTokens: 200, thinkingTokens: 300, contactStripped: true });
    // 4,000 × $1.50/M + 500 × $7.50/M = 9,750 micro-dollars, at ₹95: 92.6 → 93 paise, rounded up.
    expect(settled.costMicroUsd).toBe(9_750);
    expect(settled.costPaise).toBe(93);
    expect(settled.reply).toEqual(result.reply);
  });

  it("replays a settled row for the same key without calling again (trd D2, H3)", async () => {
    const ask = request();
    const first = await port.prepare(ask);
    fetchMock.mockResolvedValueOnce(gemini(JSON.stringify(REPLY)));
    const done = await port.run(first, await port.reserve(first), new AbortController().signal);

    const again = await port.prepare(ask);
    const found = await port.reserve(again);
    expect(found.created).toBe(false);
    const replay = await port.run(again, found, new AbortController().signal);
    expect(replay).toMatchObject({ writingId: done.writingId, replayed: true, reply: done.reply });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never calls the model twice for a row still in flight, such as a double tap (review, 2026-12-15)", async () => {
    const ask = request();
    const first = await port.prepare(ask);
    await port.reserve(first);
    const twin = await port.reserve(await port.prepare(ask));
    expect(twin.created).toBe(false);
    await expect(port.run(first, twin, new AbortController().signal)).rejects.toMatchObject({ kind: "UNCERTAIN" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives a second ask with a new attempt its own row", async () => {
    const one = await port.prepare(request());
    const two = await port.prepare(request());
    expect(one.idempotencyKey).not.toBe(two.idempotencyKey);
  });

  it("settles a call it stopped waiting for as UNKNOWN, its reservation standing as its cost (trd D8)", async () => {
    const prepared = await port.prepare(request());
    const reservation = await port.reserve(prepared);
    const reserved = reservation.row;
    const stop = new AbortController();
    fetchMock.mockImplementationOnce(() => {
      stop.abort();
      return Promise.reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
    });
    await expect(port.run(prepared, reservation, stop.signal)).rejects.toMatchObject({ kind: "UNCERTAIN" });
    const after = await row(reserved.id);
    expect(after.state).toBe("UNKNOWN");
    expect(after.costPaise).toBeNull();
    expect(after.reservedPaise).toBe(reserved.reservedPaise);
  });

  it("records a refusal and never asks another model (ADR-0076 D4)", async () => {
    const prepared = await port.prepare(request());
    const reservation = await port.reserve(prepared);
    const reserved = reservation.row;
    fetchMock.mockResolvedValueOnce(gemini("", "SAFETY"));
    await expect(port.run(prepared, reservation, new AbortController().signal)).rejects.toMatchObject({ kind: "REFUSED" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const after = await row(reserved.id);
    expect(after.state).toBe("REFUSED");
    expect(after.costPaise).toBeGreaterThan(0);
  });

  it("records a provider that never answered as FAILED at no cost", async () => {
    const prepared = await port.prepare(request());
    const reservation = await port.reserve(prepared);
    const reserved = reservation.row;
    fetchMock.mockResolvedValueOnce(new Response("high demand", { status: 503 }));
    await expect(port.run(prepared, reservation, new AbortController().signal)).rejects.toMatchObject({ kind: "UNAVAILABLE" });
    expect(await row(reserved.id)).toMatchObject({ state: "FAILED", costPaise: 0 });
  });

  it("stores a reply that kept nothing as DROPPED (W3 Empty)", async () => {
    const prepared = await port.prepare(request());
    const reservation = await port.reserve(prepared);
    const reserved = reservation.row;
    fetchMock.mockResolvedValueOnce(gemini(JSON.stringify({ name: "9876543210", description: "", keyFeatures: [], categoryId: "nope" })));
    const result = await port.run(prepared, reservation, new AbortController().signal);
    expect(result.droppedFields).toEqual(["name", "description", "keyFeatures", "categoryId"]);
    expect((await row(reserved.id)).state).toBe("DROPPED");
  });
});
