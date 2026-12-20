/**
 * video-input U1 (D1, D3, D8): what the create and the parts accept, the reservation's worst case, and the keys.
 * The names carry the spec's acceptance ids.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { videoPartsSchema, videoReadCreateSchema, videoReadIdSchema } from "@/lib/validation/schemas/video-read.schema";
import { VIDEO_LIMITS } from "@server/catalog/video";
import { VIDEO_MAX_PARTS, VIDEO_PART_BYTES } from "@server/content/video/video.constants";
import { frameKeyFor, videoIdempotencyKey, videoKeyFor } from "@server/content/video/video.types";
import { worstReadPaise } from "@server/content/video/video-read.service";

const ok = { askId: "6f1c2b1e-3b52-4c1a-9d1e-0c8f4a7b2a10", mime: "video/mp4", durationMs: 42_000, bytes: 11_000_000, showToBuyers: false };
const create = (input: unknown) => videoReadCreateSchema.safeParse(input);

describe("a video's create is parsed, never cast (D3)", () => {
  it("accepts a video of 90 seconds and 200 MB exactly (spec A1)", () => {
    expect(create({ ...ok, durationMs: VIDEO_LIMITS.maxDurationMs, bytes: VIDEO_LIMITS.maxUploadBytes }).success).toBe(true);
  });

  it("refuses a video past 90 seconds or 200 MB, and one with no length or size (spec A1)", () => {
    expect(create({ ...ok, durationMs: VIDEO_LIMITS.maxDurationMs + 1 }).success).toBe(false);
    expect(create({ ...ok, bytes: VIDEO_LIMITS.maxUploadBytes + 1 }).success).toBe(false);
    expect(create({ ...ok, durationMs: 0 }).success).toBe(false);
    expect(create({ ...ok, bytes: 0 }).success).toBe(false);
  });

  it("refuses a type outside MP4, QuickTime and WebM", () => {
    expect(create({ ...ok, mime: "video/x-msvideo" }).success).toBe(false);
    expect(create({ ...ok, mime: "video/quicktime" }).success).toBe(true);
    expect(create({ ...ok, mime: "video/webm" }).success).toBe(true);
  });

  it("showing it to buyers is off unless asked for (spec A7, Q2)", () => {
    const { showToBuyers: _omitted, ...without } = ok;
    const parsed = create(without);
    expect(parsed.success && parsed.data.showToBuyers).toBe(false);
  });

  it("takes no user, shop, product, price or state from the request: any extra field is refused (Invariant 4)", () => {
    for (const extra of [{ orgId: "x" }, { userId: "x" }, { productId: "x" }, { costPaise: 1 }, { state: "DONE" }, { uploadId: "x" }]) {
      expect(create({ ...ok, ...extra }).success).toBe(false);
    }
  });

  it("needs the device's ask id, and a uuid", () => {
    const { askId: _omitted, ...without } = ok;
    expect(create(without).success).toBe(false);
    expect(create({ ...ok, askId: "not-a-uuid" }).success).toBe(false);
  });
});

describe("the parts to sign are parsed (D3)", () => {
  it("accepts part numbers from 1 to 25, each once", () => {
    expect(videoPartsSchema.safeParse({ partNumbers: [1, 2, VIDEO_MAX_PARTS] }).success).toBe(true);
  });

  it("refuses part 0, a part past 25, a repeat, an empty list and an extra field", () => {
    expect(videoPartsSchema.safeParse({ partNumbers: [0] }).success).toBe(false);
    expect(videoPartsSchema.safeParse({ partNumbers: [VIDEO_MAX_PARTS + 1] }).success).toBe(false);
    expect(videoPartsSchema.safeParse({ partNumbers: [2, 2] }).success).toBe(false);
    expect(videoPartsSchema.safeParse({ partNumbers: [] }).success).toBe(false);
    expect(videoPartsSchema.safeParse({ partNumbers: [1], uploadId: "x" }).success).toBe(false);
  });

  it("200 MB fits in the parts' count: 25 parts of 8 MB", () => {
    expect(Math.ceil(VIDEO_LIMITS.maxUploadBytes / VIDEO_PART_BYTES)).toBe(VIDEO_MAX_PARTS);
  });

  it("a read id is a uuid", () => {
    expect(videoReadIdSchema.safeParse(ok.askId).success).toBe(true);
    expect(videoReadIdSchema.safeParse("../etc").success).toBe(false);
  });
});

describe("what a read can cost at most is priced before any video exists (D8, Q6, Q14)", () => {
  const before2027 = new Date("2026-12-20T00:00:00Z");
  const from2027 = new Date("2027-01-02T00:00:00Z");

  it("at 2027 prices and ₹86 to the dollar it is the Flex call and the one standard call after it: about ₹6.6, not ₹2.2", () => {
    const paise = worstReadPaise(from2027, 8_600);
    expect(paise).toBeGreaterThan(550);
    expect(paise).toBeLessThan(900);
  });

  it("is cheaper at the 2026 prices, which are half (the dated rows decide, never a constant)", () => {
    expect(worstReadPaise(before2027, 8_600)).toBeLessThan(worstReadPaise(from2027, 8_600));
  });

  it("moves with the day's rate", () => {
    expect(worstReadPaise(from2027, 9_500)).toBeGreaterThan(worstReadPaise(from2027, 8_600));
  });
});

describe("a read's keys are random and its own (H1)", () => {
  it("keeps the video and its frames under their prefixes, never under a product", () => {
    expect(videoKeyFor("abc")).toBe("video/abc");
    expect(frameKeyFor("abc", 2)).toBe("frames/abc/2.jpg");
  });

  it("a read's idempotency key is per attempt, and the same for the same read and attempt", () => {
    expect(videoIdempotencyKey("abc", 1)).toBe(videoIdempotencyKey("abc", 1));
    expect(videoIdempotencyKey("abc", 1)).not.toBe(videoIdempotencyKey("abc", 2));
    expect(videoIdempotencyKey("abc", 1)).not.toBe(videoIdempotencyKey("abd", 1));
  });
});

describe("the browser's bundle takes no Node (voice-input U1's review note)", () => {
  it("the schema and the constants module import neither node:crypto nor the types file that does", () => {
    const schema = readFileSync(join(__dirname, "../../src/lib/validation/schemas/video-read.schema.ts"), "utf8");
    const constants = readFileSync(join(__dirname, "../../server/content/video/video.constants.ts"), "utf8");
    expect(schema).not.toMatch(/node:crypto|video\.types|voice\.types/);
    expect(constants.split("\n").filter((line) => /^\s*(import|export .* from)\b/.test(line))).toEqual([]);
  });
});
