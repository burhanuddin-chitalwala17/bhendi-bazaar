/**
 * The contract every text adapter keeps (ai-listing-assist trd D3), the text twin of
 * `generation-adapter-contract.test.ts`: the same recorded answers — a reply, a safety refusal, a
 * prompt block, a reply cut off at its token cap, a rate limit, malformed JSON, missing usage —
 * classify the same way whichever provider said them. A new adapter joins `CASES`. `fetch` is
 * stubbed throughout; nothing goes near a network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MEDIA_RESOLUTION, WRITING_FAILURE, WritingFailure } from "@server/content/writing/writing.types";
import { writingModelById, type WritingModel } from "@server/content/writing/registry";
import type { WritingAdapter, WritingAdapterCall } from "@server/content/writing/adapters/adapter";
import { geminiWritingAdapter } from "@server/content/writing/adapters/gemini";

const REPLY = { name: "Blue cotton kurta", description: "A blue kurta.", keyFeatures: ["Cotton"], categoryId: "c1" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

interface Case {
  name: string;
  adapter: WritingAdapter;
  model: string;
  env: Record<string, string>;
  success: () => Response;
  usage: { inputTokens: number; outputTokens: number; thinkingTokens: number };
  safetyRefusal: () => Response;
  promptBlock: () => Response;
  cutOff: () => Response;
  malformed: () => Response;
  noUsage: () => Response;
  assertRequest: (url: string, init: RequestInit) => void;
}

/** The live replies' shape of 2026-12-16 (docs/INTEGRATIONS.md), with Flash's `thoughtsTokenCount` added. */
const geminiReply = (text: string, finishReason = "STOP", usage: unknown = { promptTokenCount: 2_710, candidatesTokenCount: 95, thoughtsTokenCount: 310, totalTokenCount: 3_115 }) =>
  json({ candidates: [{ content: { role: "model", parts: [{ text, thoughtSignature: "sig" }] }, finishReason }], usageMetadata: usage, modelVersion: "gemini-3.8-flash" });

const CASES: Case[] = [
  {
    name: "Gemini",
    adapter: geminiWritingAdapter,
    model: "gemini-3.8-flash",
    env: { WRITING_GEMINI_API_KEY: "wk" },
    success: () => geminiReply(JSON.stringify(REPLY)),
    usage: { inputTokens: 2_710, outputTokens: 95, thinkingTokens: 310 },
    safetyRefusal: () => geminiReply("", "SAFETY"),
    promptBlock: () => json({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" }, usageMetadata: { promptTokenCount: 2_710, totalTokenCount: 2_710 } }),
    cutOff: () => geminiReply('{"name": "Blue', "MAX_TOKENS"),
    malformed: () => geminiReply("{not json"),
    noUsage: () => json({ candidates: [{ content: { parts: [{ text: JSON.stringify(REPLY) }] }, finishReason: "STOP" }] }),
    assertRequest: (url, init) => {
      expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
      expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("wk");
      const body = JSON.parse(String(init.body)) as { contents: Array<{ parts: unknown[] }>; generationConfig: Record<string, unknown> };
      // The platform's words and the shop's data are separate parts (trd D7).
      expect(body.contents[0]!.parts).toEqual([
        { text: "the rules" },
        { text: "<shop_notes>\ncotton\n</shop_notes>" },
        { inlineData: { mimeType: "image/webp", data: Buffer.from("photo").toString("base64") } },
      ]);
      expect(body.generationConfig).toEqual({
        responseMimeType: "application/json",
        responseJsonSchema: { type: "object" },
        maxOutputTokens: 3_072,
        mediaResolution: "MEDIA_RESOLUTION_MEDIUM",
        thinkingConfig: { thinkingLevel: "low" },
      });
    },
  },
];

const ENV_KEYS = ["WRITING_GEMINI_API_KEY", "IMAGE_GEN_GEMINI_API_KEY"];
const fetchMock = vi.fn();
const input: WritingAdapterCall = {
  instructions: "the rules",
  data: "<shop_notes>\ncotton\n</shop_notes>",
  images: [{ bytes: Buffer.from("photo"), mimeType: "image/webp" }],
  responseSchema: { type: "object" },
  maxOutputTokens: 3_072,
  mediaResolution: MEDIA_RESOLUTION.MEDIUM,
};
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of ENV_KEYS) if (saved[key] !== undefined) process.env[key] = saved[key];
});

describe.each(CASES)("$name text adapter", (c) => {
  const model = writingModelById(c.model) as WritingModel;
  const configure = () => Object.assign(process.env, c.env);
  const call = () => c.adapter.call(model, input, new AbortController().signal);
  const failsWith = async (kind: string, billed: boolean) => {
    const failure = await call().then(
      () => null,
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(WritingFailure);
    expect(failure).toMatchObject({ kind });
    expect((failure as WritingFailure).usage !== null).toBe(billed);
  };

  it("is not configured without its key, and refuses as unavailable without a call", async () => {
    expect(c.adapter.isConfigured()).toBe(false);
    await failsWith(WRITING_FAILURE.UNAVAILABLE, false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the provider's own shape and returns the decoded reply with its usage", async () => {
    configure();
    fetchMock.mockResolvedValueOnce(c.success());
    await expect(call()).resolves.toEqual({ json: REPLY, usage: c.usage });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    c.assertRequest(url, init);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["a safety refusal", (k: Case) => k.safetyRefusal(), WRITING_FAILURE.REFUSED, true],
    ["a prompt block", (k: Case) => k.promptBlock(), WRITING_FAILURE.REFUSED, true],
    ["a reply cut off at its token cap", (k: Case) => k.cutOff(), WRITING_FAILURE.BAD_OUTPUT, true],
    ["malformed JSON in the reply", (k: Case) => k.malformed(), WRITING_FAILURE.BAD_OUTPUT, true],
    // Unpriceable: its reservation stands as its cost (trd D2).
    ["a reply without usage", (k: Case) => k.noUsage(), WRITING_FAILURE.BAD_OUTPUT, false],
    ["a 429", () => new Response("slow down", { status: 429 }), WRITING_FAILURE.UNAVAILABLE, false],
    ["a 503", () => new Response("high demand", { status: 503 }), WRITING_FAILURE.UNAVAILABLE, false],
    ["a 402", () => new Response("prepayment credits are depleted", { status: 402 }), WRITING_FAILURE.UNAVAILABLE, false],
    ["a 400", () => new Response("bad", { status: 400 }), WRITING_FAILURE.BAD_OUTPUT, false],
    ["a body that is not JSON", () => new Response("<html>", { status: 200 }), WRITING_FAILURE.BAD_OUTPUT, false],
  ])("classifies %s", async (_, reply, kind, billed) => {
    configure();
    fetchMock.mockResolvedValueOnce(reply(c));
    await failsWith(kind, billed);
  });

  it("calls a connection that never opened unavailable, and one stopped after sending uncertain (trd D8)", async () => {
    configure();
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await failsWith(WRITING_FAILURE.UNAVAILABLE, false);
    const stop = new AbortController();
    fetchMock.mockImplementationOnce(() => {
      stop.abort();
      return Promise.reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
    });
    await expect(c.adapter.call(model, input, stop.signal)).rejects.toMatchObject({ kind: WRITING_FAILURE.UNCERTAIN });
  });

  it("calls a reply stopped while its body arrived uncertain, not bad output (review, 2026-12-15)", async () => {
    configure();
    const stop = new AbortController();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"candidates": ['));
        stop.abort();
        controller.error(Object.assign(new Error("aborted"), { name: "AbortError" }));
      },
    });
    fetchMock.mockResolvedValueOnce(new Response(body, { status: 200 }));
    await expect(c.adapter.call(model, input, stop.signal)).rejects.toMatchObject({ kind: WRITING_FAILURE.UNCERTAIN });
  });
});

describe("the Gemini text key", () => {
  it("falls back to the image key until the owner separates them (trd D3)", () => {
    process.env.IMAGE_GEN_GEMINI_API_KEY = "ik";
    expect(geminiWritingAdapter.isConfigured()).toBe(true);
  });
});
