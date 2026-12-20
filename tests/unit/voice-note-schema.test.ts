/**
 * voice-input U1 (D3, D5): what the create accepts, and what a note can cost at most before any audio exists.
 * The names carry the spec's acceptance ids.
 */
import { describe, expect, it } from "vitest";
import { voiceNoteCreateSchema, voiceNoteIdSchema, voiceNoteListQuerySchema } from "@/lib/validation/schemas/voice-note.schema";
import { VOICE_MAX_BYTES, VOICE_MAX_DURATION_MS, voiceIdempotencyKey, voiceKeyFor } from "@server/content/voice/voice.types";
import { worstNotePaise } from "@server/content/voice/voice.service";

const ok = { box: "NOTES", mime: "audio/webm", durationMs: 40_000, bytes: 300_000 };
const refusal = (input: unknown) => voiceNoteCreateSchema.safeParse(input);

describe("a voice note's create is parsed, never cast (D3)", () => {
  it("accepts a note of two minutes and 3 MB exactly, and one at a time", () => {
    expect(refusal({ ...ok, durationMs: VOICE_MAX_DURATION_MS, bytes: VOICE_MAX_BYTES }).success).toBe(true);
  });

  it("refuses a note past two minutes (spec A3)", () => {
    expect(refusal({ ...ok, durationMs: VOICE_MAX_DURATION_MS + 1 }).success).toBe(false);
  });

  it("refuses a note past 3 MB, and one with no length or size", () => {
    expect(refusal({ ...ok, bytes: VOICE_MAX_BYTES + 1 }).success).toBe(false);
    expect(refusal({ ...ok, durationMs: 0 }).success).toBe(false);
    expect(refusal({ ...ok, bytes: 0 }).success).toBe(false);
  });

  it("refuses a type outside WebM, MP4 and Ogg", () => {
    expect(refusal({ ...ok, mime: "audio/wav" }).success).toBe(false);
    expect(refusal({ ...ok, mime: "audio/mp4" }).success).toBe(true);
    expect(refusal({ ...ok, mime: "audio/ogg" }).success).toBe(true);
  });

  it("takes no user, shop, product or price from the request: any extra field is refused (Invariant 4)", () => {
    for (const extra of [{ orgId: "x" }, { userId: "x" }, { productId: "x" }, { costPaise: 1 }, { state: "DONE" }]) {
      expect(refusal({ ...ok, ...extra }).success).toBe(false);
    }
  });

  it("a fact key goes with the answer box and only there", () => {
    expect(refusal({ ...ok, box: "ANSWER", factKey: "material" }).success).toBe(true);
    expect(refusal({ ...ok, box: "ANSWER" }).success).toBe(false);
    expect(refusal({ ...ok, box: "CHAT", factKey: "material" }).success).toBe(false);
    expect(refusal({ ...ok, box: "NOTES", factKey: null }).success).toBe(true);
  });

  it("the list query and a note id are checked too", () => {
    expect(voiceNoteListQuerySchema.safeParse({ box: "CHAT" }).success).toBe(true);
    expect(voiceNoteListQuerySchema.safeParse({ box: "OTHER" }).success).toBe(false);
    expect(voiceNoteIdSchema.safeParse("../../etc").success).toBe(false);
    expect(voiceNoteIdSchema.safeParse(crypto.randomUUID()).success).toBe(true);
  });
});

describe("a note's key and its worst cost (D1, D4, D5)", () => {
  it("the object key is the note's random id, never a product's (R6)", () => {
    expect(voiceKeyFor("abc")).toBe("voice/abc");
  });

  it("each note has its own idempotency key, and the same note always the same one (A-key per note)", () => {
    expect(voiceIdempotencyKey("n1")).not.toBe(voiceIdempotencyKey("n2"));
    expect(voiceIdempotencyKey("n1")).toBe(voiceIdempotencyKey("n1"));
  });

  it("at 2027 prices a two-minute note reserves under 2 rupees, as the TRD priced it (Q5)", () => {
    // 3,840 audio + 600 prompt tokens in, 2,048 out, at 8,600 paise to the dollar (the TRD's ₹1.9).
    const paise = worstNotePaise(new Date("2027-02-01T00:00:00Z"), 8_600);
    expect(paise).toBeGreaterThan(180);
    expect(paise).toBeLessThanOrEqual(200);
  });

  it("is priced at the rate of the day it is made: the earlier price row is lower", () => {
    expect(worstNotePaise(new Date("2026-12-20T00:00:00Z"), 9_500)).toBeLessThan(worstNotePaise(new Date("2027-02-01T00:00:00Z"), 9_500));
  });
});
