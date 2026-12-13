/** A chat's file as the media route answers it (inbox-core D2, R8; decisions Q27). */
import { describe, expect, it } from "vitest";
import { byteRange, servedAs } from "@server/inbox/inbox-media";

describe("a message's file", () => {
  it("serves only audio, video and plain images inline; anything else downloads (spec A4)", () => {
    expect(servedAs("audio/ogg")).toEqual({ type: "audio/ogg", disposition: "inline" });
    expect(servedAs("image/jpeg").disposition).toBe("inline");
    for (const risky of ["text/html", "image/svg+xml", "application/pdf", null]) {
      expect(servedAs(risky)).toEqual({ type: "application/octet-stream", disposition: "attachment" });
    }
  });

  it("answers a byte range, so a voice note plays in Safari", () => {
    expect(byteRange("bytes=0-1", 10)).toEqual({ start: 0, end: 1 });
    expect(byteRange("bytes=4-", 10)).toEqual({ start: 4, end: 9 });
    expect(byteRange("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
    expect(byteRange("bytes=0-99", 10)).toEqual({ start: 0, end: 9 });
    expect(byteRange("bytes=20-", 10)).toBe("unsatisfiable");
    expect(byteRange(null, 10)).toBeNull();
    expect(byteRange("bytes=-", 10)).toBeNull();
  });
});
