/**
 * Use this video and Try again are parsed, never cast (Invariant 4; video-input D6, D8): only the ticked frame numbers, the words as
 * corrected and the notes, nothing that names a photo, an asset, a field or another shop; a suggest ask may name the read it follows.
 */
import { describe, expect, it } from "vitest";
import { videoReadRetrySchema, videoReadUseSchema } from "@/lib/validation/schemas/video-read.schema";
import { suggestRequestSchema } from "@/lib/validation/schemas/assist.schema";
import { suggestionOf } from "@server/content/writing/writing.types";

describe("the use body (spec A6)", () => {
  it("takes ticked frames in order, the words and the notes", () => {
    expect(videoReadUseSchema.parse({ frames: [3, 1], text: " cotton ", notes: " x " })).toEqual({ frames: [3, 1], text: " cotton ", notes: "x" });
    expect(videoReadUseSchema.parse({})).toEqual({ frames: [], notes: "" });
  });

  it("refuses a frame outside the four, a frame ticked twice, a fifth frame and any field it does not know", () => {
    for (const bad of [{ frames: [0] }, { frames: [5] }, { frames: [1, 1] }, { frames: [1, 2, 3, 4, 1] }, { frames: [1.5] }, { assetId: "x" }, { frames: [1], photoIds: ["a"] }, { suggestion: {} }]) {
      expect(videoReadUseSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("the retry body (D8)", () => {
  it("names nothing", () => {
    expect(videoReadRetrySchema.safeParse({}).success).toBe(true);
    expect(videoReadRetrySchema.safeParse({ readId: "x" }).success).toBe(false);
  });
});

describe("the suggest body may name the read it follows (Q13)", () => {
  const askId = "6f1c2a3e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";
  it("takes a uuid read id and refuses another shape", () => {
    expect(suggestRequestSchema.parse({ askId, readId: askId }).readId).toBe(askId);
    expect(suggestRequestSchema.safeParse({ askId, readId: "not-a-uuid" }).success).toBe(false);
    expect(suggestRequestSchema.parse({ askId }).readId).toBeUndefined();
  });
});

describe("a stored reply's suggestion", () => {
  it("is the reply itself for a photo ask and its own part for a video's", () => {
    expect(suggestionOf({ name: "A" })).toEqual({ name: "A" });
    expect(suggestionOf({ suggestion: { name: "B" }, transcript: { text: "x" } })).toEqual({ name: "B" });
    expect(suggestionOf(null)).toEqual({});
  });
});
