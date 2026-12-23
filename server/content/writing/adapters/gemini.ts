import { WRITING_FAILURE, WritingFailure, MEDIA_RESOLUTION, WRITING_TIER, type WritingUsage } from "@server/content/writing/writing.types";
import { WRITING_ADAPTER } from "@server/content/writing/registry";
import { OUTBOUND_TIMEOUT_MS } from "@server/shared/deadline";
import { signalledFetch, type WritingAdapter } from "@server/content/writing/adapters/adapter";

/**
 * Gemini's `generateContent` for text (ai-listing-assist trd D3). Request, reply and usage shapes are
 * the live replies' of 2026-12-16, recorded in docs/INTEGRATIONS.md.
 */
const endpoint = (path: string) => `https://generativelanguage.googleapis.com/v1beta/models/${path}:generateContent`;

/** Its own key, so its spend can be told apart by project; the image key until the owner splits them. */
const apiKey = () => process.env.WRITING_GEMINI_API_KEY?.trim() || process.env.IMAGE_GEN_GEMINI_API_KEY?.trim() || undefined;

const RESOLUTION = { [MEDIA_RESOLUTION.MEDIUM]: "MEDIA_RESOLUTION_MEDIUM", [MEDIA_RESOLUTION.LOW]: "MEDIA_RESOLUTION_LOW" } as const;

/**
 * Flex is chosen per request (bulk-photo-drop Q4). The field name is the API's documented `service_tier`; it is
 * unverified against a live reply, so a first Flex call is recorded in docs/INTEGRATIONS.md when a key exists.
 */
const SERVICE_TIER = { [WRITING_TIER.FLEX]: "flex" } as const;

/** gemini-3.8-flash refuses `minimal` at generation (400, 2026-12-15); `low` is its lowest. */
const LOWEST_THINKING = "low";

/** Finish reasons that mean the provider's own check stopped the answer: never routed around. */
const REFUSED_FINISH = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "IMAGE_SAFETY"]);

interface Reply {
  promptFeedback?: { blockReason?: string };
  candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

function usageOf(reply: Reply): WritingUsage | null {
  const usage = reply.usageMetadata;
  if (typeof usage?.promptTokenCount !== "number") return null;
  return {
    inputTokens: usage.promptTokenCount,
    outputTokens: usage.candidatesTokenCount ?? 0,
    thinkingTokens: usage.thoughtsTokenCount ?? 0,
  };
}

function classifyHttp(status: number): WritingFailure {
  // A rate limit, an outage, an empty account or a bad key: another model may answer.
  if (status === 429 || status >= 500 || status === 401 || status === 402 || status === 403) {
    return new WritingFailure(WRITING_FAILURE.UNAVAILABLE, `${status}`);
  }
  return new WritingFailure(WRITING_FAILURE.BAD_OUTPUT, `${status}`);
}

export const geminiWritingAdapter: WritingAdapter = {
  key: WRITING_ADAPTER.GEMINI,
  isConfigured: () => apiKey() !== undefined,
  async call(model, input, signal) {
    const key = apiKey();
    if (!key) throw new WritingFailure(WRITING_FAILURE.UNAVAILABLE, "not configured");
    const response = await signalledFetch(
      endpoint(model.path),
      {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({
          ...(input.tier === WRITING_TIER.FLEX ? { service_tier: SERVICE_TIER[input.tier] } : {}),
          contents: [
            {
              role: "user",
              parts: [
                { text: input.instructions },
                { text: input.data },
                ...(input.video ? [{ inlineData: { mimeType: input.video.mimeType, data: input.video.bytes.toString("base64") } }] : []),
                ...input.images.flatMap((image, i) => [
                  ...(input.numberImages ? [{ text: `Photo ${i + 1}` }] : []),
                  { inlineData: { mimeType: image.mimeType, data: image.bytes.toString("base64") } },
                ]),
                ...(input.audio ? [{ inlineData: { mimeType: input.audio.mimeType, data: input.audio.bytes.toString("base64") } }] : []),
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: input.responseSchema,
            maxOutputTokens: input.maxOutputTokens,
            mediaResolution: RESOLUTION[input.mediaResolution],
            thinkingConfig: { thinkingLevel: LOWEST_THINKING },
          },
        }),
      },
      signal,
      input.deadlineMs ? Math.max(input.deadlineMs, OUTBOUND_TIMEOUT_MS.transfer) : undefined,
    );
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw classifyHttp(response.status);
    }
    const reply = (await response.json().catch(() => null)) as Reply | null;
    // Stopped while the body was arriving: sent and maybe billed, as any abort after sending (trd D8).
    if (!reply && signal.aborted) throw new WritingFailure(WRITING_FAILURE.UNCERTAIN, "aborted while reading");
    if (!reply) throw new WritingFailure(WRITING_FAILURE.BAD_OUTPUT, "not JSON");
    const usage = usageOf(reply);
    if (reply.promptFeedback?.blockReason) {
      throw new WritingFailure(WRITING_FAILURE.REFUSED, `prompt ${reply.promptFeedback.blockReason}`, usage);
    }
    const [candidate] = reply.candidates ?? [];
    const finish = candidate?.finishReason ?? "none";
    if (REFUSED_FINISH.has(finish)) throw new WritingFailure(WRITING_FAILURE.REFUSED, finish, usage);
    if (finish !== "STOP") throw new WritingFailure(WRITING_FAILURE.BAD_OUTPUT, finish, usage);
    // Without usage the call cannot be priced; its reservation then stands as its cost (trd D2).
    if (!usage) throw new WritingFailure(WRITING_FAILURE.BAD_OUTPUT, "no usage");
    const text = (candidate?.content?.parts ?? []).filter((part) => !part.thought && typeof part.text === "string").map((part) => part.text).join("");
    try {
      return { json: JSON.parse(text) as unknown, usage };
    } catch {
      throw new WritingFailure(WRITING_FAILURE.BAD_OUTPUT, "reply is not JSON", usage);
    }
  },
};
