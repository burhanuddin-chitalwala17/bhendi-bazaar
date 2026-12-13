/** What each surface hands the one full-screen viewer (ADR-0040 Decision 2). */
import { describe, expect, it } from "vitest";
import { productViewerItem } from "@/components/shared/media-viewer";
import { libraryViewerItem } from "@/components/org/library-viewer";
import type { MediaAssetDto } from "@server/catalog/media-library.types";

describe("productViewerItem", () => {
  it("shows a video nobody has answered for yet as processing, never as broken", () => {
    expect(productViewerItem({ kind: "VIDEO", ref: "v.mov" }).state).toBe("processing");
  });

  it("keeps a video's own state and playable copies", () => {
    const renditions = [{ key: "720", url: "v-720.mp4", width: 720, height: 1280 }];
    const item = productViewerItem({ kind: "VIDEO", ref: "v.mov", state: "ready", renditions, poster: "p.jpg", durationMs: 9000 });
    expect(item).toMatchObject({ state: "ready", renditions, poster: "p.jpg", durationMs: 9000, src: "v.mov" });
  });

  it("gives a photograph and a link no video state", () => {
    expect(productViewerItem({ kind: "IMAGE", ref: "a.jpg", state: "failed" }).state).toBeNull();
    expect(productViewerItem({ kind: "YOUTUBE", ref: "abc" })).toMatchObject({ kind: "YOUTUBE", src: "abc", state: null });
  });
});

describe("libraryViewerItem", () => {
  const asset = (over: Partial<MediaAssetDto>) => ({ id: "a1", kind: "VIDEO", ref: "v.mov", poster: null, renditions: [], durationMs: null, failureReason: null, state: "READY", ...over }) as MediaAssetDto;

  it("reads a YouTube embed as a YouTube slide", () => {
    expect(libraryViewerItem(asset({ kind: "VIDEO_EMBED", state: "READY" })).kind).toBe("YOUTUBE");
  });

  it("maps each video state, with anything unfinished as processing", () => {
    expect(libraryViewerItem(asset({ state: "READY" })).state).toBe("ready");
    expect(libraryViewerItem(asset({ state: "FAILED", failureReason: "Too long" }))).toMatchObject({ state: "failed", failureReason: "Too long" });
    expect(libraryViewerItem(asset({ state: "PENDING" })).state).toBe("processing");
    expect(libraryViewerItem(asset({ state: "PROCESSING" })).state).toBe("processing");
  });
});
