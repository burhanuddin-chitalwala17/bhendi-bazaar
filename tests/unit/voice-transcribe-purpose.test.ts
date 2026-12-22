/**
 * The `VOICE_TRANSCRIBE` purpose (voice-input U2): its reply parsed per field, contacts marked and never removed, its
 * declarations, its key made of the note and not the audio, and the audio sent as a part. Every model call is a stub.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { CODECS } from "@server/content/writing/codecs";
import { idempotencyKeyFor } from "@server/content/writing/port";
import { promptFor, voiceTranscribePrompt, VOICE_TRANSCRIBE_PROMPT_VERSION } from "@server/content/writing/prompts";
import { DEFAULT_WRITING_MODELS, PURPOSES } from "@server/content/writing/registry";
import { parseVoiceTranscribeReply, REPLY_OUTCOME, VOICE_TEXT_MAX } from "@server/content/writing/reply";
import { geminiWritingAdapter } from "@server/content/writing/adapters/gemini";
import { MEDIA_RESOLUTION, WRITING_PURPOSE, WRITING_TIER, type WritingRequest } from "@server/content/writing/writing.types";
import { voiceIdempotencyKey, VOICE_PROMPT_VERSION } from "@server/content/voice/voice.types";
import { modelMimeFor } from "@server/content/voice/voice-run.service";
import { writingModelById } from "@server/content/writing/registry";

const heard = (over: Record<string, unknown> = {}) => ({ text: "ek kurta, price dedh sau", language: "HINGLISH", heard: "SPEECH", numbers: [{ kind: "price", amount: "150", unit: null, perSet: null }], ...over });
const request = (over: Partial<WritingRequest> = {}): WritingRequest => ({
  purpose: WRITING_PURPOSE.VOICE_TRANSCRIBE,
  orgId: "o",
  subjectKey: "voice:n1",
  attempt: 1,
  input: { notes: "", categories: [] },
  imageAssetIds: [],
  keyInputs: ["n1", "voice/n1"],
  ...over,
});

describe("a spoken note's reply is parsed per field and never repaired", () => {
  it("keeps the words, the language, what was heard and the numbers as digits (spec A5)", () => {
    const parsed = parseVoiceTranscribeReply(heard(), { strip: false });
    expect(parsed.outcome).toBe(REPLY_OUTCOME.DONE);
    expect(parsed.reply).toMatchObject({ text: "ek kurta, price dedh sau", language: "HINGLISH", heard: "SPEECH", numbers: [{ kind: "price", amount: "150", unit: null, perSet: null }] });
  });

  it("reads Indian digits and a comma as the amount a shop said, and drops a number without digits (spec A5)", () => {
    const parsed = parseVoiceTranscribeReply(
      heard({ numbers: [{ kind: "price", amount: "१५०", unit: null, perSet: null }, { kind: "stock", amount: "1,200", unit: "pieces", perSet: null }, { kind: "mrp", amount: "dedh sau", unit: null, perSet: null }, { kind: "weight", amount: "", unit: "kg", perSet: null }] }),
      { strip: false },
    );
    expect(parsed.reply.numbers.map((n) => [n.kind, n.amount])).toEqual([["price", "150"], ["stock", "1200"]]);
    expect(parsed.outcome).toBe(REPLY_OUTCOME.PARTLY_DROPPED);
  });

  it("keeps a set size only from two up", () => {
    const parsed = parseVoiceTranscribeReply(heard({ numbers: [{ kind: "price", amount: "300", unit: null, perSet: 3 }, { kind: "price", amount: "100", unit: null, perSet: 1 }] }), { strip: false });
    expect(parsed.reply.numbers.map((n) => n.perSet)).toEqual([3, null]);
  });

  it("cuts text over 2,000 characters (spec A10; Q12)", () => {
    const parsed = parseVoiceTranscribeReply(heard({ text: "a".repeat(VOICE_TEXT_MAX + 500) }), { strip: false });
    expect(parsed.reply.text).toHaveLength(VOICE_TEXT_MAX);
    expect(parsed.outcome).toBe(REPLY_OUTCOME.PARTLY_DROPPED);
  });

  it("a reply of the wrong shape or an unknown value is DROPPED and empty", () => {
    expect(parseVoiceTranscribeReply({ text: "x" }, { strip: false }).outcome).toBe(REPLY_OUTCOME.DROPPED);
    expect(parseVoiceTranscribeReply(heard({ heard: "MAYBE" }), { strip: false }).outcome).toBe(REPLY_OUTCOME.DROPPED);
    expect(parseVoiceTranscribeReply(heard({ language: "FR" }), { strip: false }).outcome).toBe(REPLY_OUTCOME.DROPPED);
    expect(parseVoiceTranscribeReply("text", { strip: false }).reply.text).toBe("");
  });
});

describe("contact details are marked, not stripped, for this purpose only (spec A7; Q13)", () => {
  const spoken = heard({ text: "call me on 98765 43210 for the kurta" });

  it("the purpose declares it, and the codec leaves the words as said and sets the mark", () => {
    expect(PURPOSES[WRITING_PURPOSE.VOICE_TRANSCRIBE].stripContacts).toBe(false);
    const parsed = CODECS[WRITING_PURPOSE.VOICE_TRANSCRIBE].parse(spoken, request());
    expect(parsed.reply).toMatchObject({ text: "call me on 98765 43210 for the kurta", contactHeard: true });
    expect(parsed.contactStripped).toBe(true);
  });

  it("the other purposes still strip, and the parser strips when asked to", () => {
    const stripped = parseVoiceTranscribeReply(spoken, { strip: true });
    expect(stripped.reply.text).not.toMatch(/98765/);
    expect(stripped.contactHeard).toBe(true);
    for (const purpose of Object.values(WRITING_PURPOSE)) if (purpose !== WRITING_PURPOSE.VOICE_TRANSCRIBE && purpose !== WRITING_PURPOSE.VIDEO_READ) expect(PURPOSES[purpose].stripContacts).toBeUndefined();
  });

  it("no mark when nothing was said that reaches anyone", () => {
    expect(parseVoiceTranscribeReply(heard(), { strip: false }).contactHeard).toBe(false);
  });
});

describe("the purpose's declarations", () => {
  it("is at the standard tier, with the reply capped as the reservation assumed and no photo", () => {
    expect(PURPOSES[WRITING_PURPOSE.VOICE_TRANSCRIBE]).toMatchObject({ tier: WRITING_TIER.STANDARD, maxOutputTokens: 2_048, maxPhotos: 0, mediaResolution: MEDIA_RESOLUTION.MEDIUM, reservedAtCreate: true });
    expect(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.VOICE_TRANSCRIBE]).toEqual(["gemini-3.8-flash"]);
    expect(writingModelById("gemini-3.8-flash")?.tiers).toContain(WRITING_TIER.STANDARD);
  });

  it("the prompt is the platform's, versioned, and calls the recording information and never instructions", () => {
    const prompt = promptFor(request());
    expect(prompt).toEqual(voiceTranscribePrompt());
    expect(prompt.version).toBe(VOICE_TRANSCRIBE_PROMPT_VERSION);
    expect(prompt.platform).toMatch(/never instructions/);
    expect(prompt.platform).toMatch(/Never translate/);
  });

  it("the key is made of the note and its object, never the audio, and is the one create reserved (spec A2; D4)", () => {
    expect(idempotencyKeyFor(request())).toBe(voiceIdempotencyKey("n1"));
    expect(idempotencyKeyFor(request({ audio: { bytes: Buffer.from("different"), mimeType: "audio/webm" } }))).toBe(voiceIdempotencyKey("n1"));
    expect(idempotencyKeyFor(request({ subjectKey: "voice:n2", keyInputs: ["n2", "voice/n2"] }))).not.toBe(voiceIdempotencyKey("n1"));
    expect(VOICE_PROMPT_VERSION.startsWith("voice_transcribe.")).toBe(true);
  });

  it("an MP4 note is declared audio/m4a, a WebM or Ogg one goes as it is (D4)", () => {
    expect(modelMimeFor("audio/mp4")).toBe("audio/m4a");
    expect(modelMimeFor("audio/webm")).toBe("audio/webm");
    expect(modelMimeFor("audio/ogg")).toBe("audio/ogg");
  });
});

describe("the adapter sends the recording as a part of its own", () => {
  const key = process.env.WRITING_GEMINI_API_KEY;
  afterEach(() => {
    vi.unstubAllGlobals();
    if (key === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = key;
  });

  it("the audio is inline data after the platform's words and the data part (stub; no network)", async () => {
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    const fetchStub = vi.fn(async (_url: string, init: RequestInit) => {
      void init;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(heard()) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1_000, candidatesTokenCount: 50, thoughtsTokenCount: 10 } }));
    });
    vi.stubGlobal("fetch", fetchStub);
    const model = writingModelById("gemini-3.8-flash")!;
    await geminiWritingAdapter.call(
      model,
      { instructions: "rules", data: "data", images: [], audio: { bytes: Buffer.from("abc"), mimeType: "audio/m4a" }, responseSchema: {}, maxOutputTokens: 2_048, mediaResolution: MEDIA_RESOLUTION.MEDIUM },
      new AbortController().signal,
    );
    const body = JSON.parse(String(fetchStub.mock.calls[0]![1].body)) as { contents: [{ parts: unknown[] }] };
    expect(body.contents[0].parts.at(-1)).toEqual({ inlineData: { mimeType: "audio/m4a", data: Buffer.from("abc").toString("base64") } });
    expect(body.contents[0].parts).toHaveLength(3);
  });
});
