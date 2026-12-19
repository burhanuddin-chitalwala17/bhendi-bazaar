import { describe, expect, it } from "vitest";
import { ensureCover } from "@/components/product/gallery-order";

const photo = (ref: string, isThumbnail = false) => ({ kind: "IMAGE" as const, ref, isThumbnail });
const video = (ref: string) => ({ kind: "VIDEO" as const, ref, isThumbnail: false });

describe("ensureCover keeps the shop's choice (smooth-listing)", () => {
  it("makes the first photograph the cover when none is flagged", () => {
    expect(ensureCover([photo("a"), photo("b")]).map((m) => m.isThumbnail)).toEqual([true, false]);
  });

  it("keeps a flagged cover through an edit that names no cover (add, caption, move, remove another)", () => {
    const gallery = [photo("a"), photo("b", true), photo("c")];
    expect(ensureCover(gallery).map((m) => m.isThumbnail)).toEqual([false, true, false]);
    expect(ensureCover([...gallery, photo("d")]).find((m) => m.isThumbnail)?.ref).toBe("b");
  });

  it("moves the cover only when one is chosen, and hands it on when the cover is removed", () => {
    const gallery = [photo("a", true), photo("b"), photo("c")];
    expect(ensureCover(gallery, "c").find((m) => m.isThumbnail)?.ref).toBe("c");
    expect(ensureCover(gallery.filter((m) => m.ref !== "a")).find((m) => m.isThumbnail)?.ref).toBe("b");
  });

  it("never picks a video, and returns the same array when nothing changes", () => {
    expect(ensureCover([video("v"), photo("a")]).find((m) => m.isThumbnail)?.ref).toBe("a");
    const settled = [photo("a", true), photo("b")];
    expect(ensureCover(settled)).toBe(settled);
  });
});
