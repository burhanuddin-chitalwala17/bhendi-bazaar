/** Where spoken words go and when their mark holds; the recorder's type choice and refusals (voice-input D3, Q7, ux.md V2/V4). */
import { describe, expect, it } from "vitest";
import { appendWords, clock, markHolds } from "@/components/listing/voice/voice-text";
import { MIC_PROBLEM, pickRecordingType, problemOf } from "@/components/listing/voice/voice-recorder";

describe("spoken words in a box (A2, Q7)", () => {
  it("lands after what is typed, on a new line, replacing nothing (A2)", () => {
    expect(appendWords("cotton kurta  ", "hand block print")).toBe("cotton kurta\nhand block print");
  });
  it("is the words alone in an empty box, and nothing for no words (A2)", () => {
    expect(appendWords("", " namaste ")).toBe("namaste");
    expect(appendWords("typed", "   ")).toBe("typed");
  });
  it("keeps the voice mark while any spoken word remains, drops it once all are retyped away or the box is cleared (V4 Stale)", () => {
    expect(markHolds("cotton kurta block print", "Block print kurta")).toBe(true);
    expect(markHolds("only kurta left", "block print kurta")).toBe(true);
    expect(markHolds("something else entirely", "block print kurta")).toBe(false);
    expect(markHolds("   ", "block print")).toBe(false);
    expect(markHolds("block print", null)).toBe(false);
  });
  it("reads the clock as m:ss (V2)", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(38_900)).toBe("0:38");
    expect(clock(120_000)).toBe("2:00");
  });
});

describe("the recorder's type and refusals (D3, A8)", () => {
  it("tries WebM first, then MP4, then Ogg, and none when nothing is supported (D3)", () => {
    expect(pickRecordingType(() => true)?.mime).toBe("audio/webm");
    expect(pickRecordingType((type) => type === "audio/mp4")?.mime).toBe("audio/mp4");
    expect(pickRecordingType((type) => type.startsWith("audio/ogg"))?.mime).toBe("audio/ogg");
    expect(pickRecordingType(() => false)).toBeNull();
  });
  it("tells a blocked microphone from a busy one and from none (V1)", () => {
    expect(problemOf({ name: "NotAllowedError" })).toBe(MIC_PROBLEM.BLOCKED);
    expect(problemOf({ name: "NotReadableError" })).toBe(MIC_PROBLEM.BUSY);
    expect(problemOf({ name: "NotFoundError" })).toBe(MIC_PROBLEM.UNSUPPORTED);
    expect(problemOf(null)).toBe(MIC_PROBLEM.UNSUPPORTED);
  });
});
