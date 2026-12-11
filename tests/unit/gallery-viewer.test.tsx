/**
 * The product editor's full view shows every gallery item, not only photographs: a ready video
 * plays, a processing or failed one says why it does not, and a YouTube link embeds.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/components/product/video-player", () => ({
  VideoPlayer: ({ renditions }: { renditions: { key: string }[] }) => <div data-testid="player">{renditions[0].key}</div>,
}));
vi.mock("@/components/product/youtube-embed", () => ({ YouTubeEmbed: ({ ref_ }: { ref_: string }) => <div data-testid="youtube">{ref_}</div> }));
vi.mock("@/components/shared/zoomable-image", () => ({ ZoomableImage: ({ src }: { src: string }) => <div data-testid="photo">{src}</div> }));

const { GalleryViewer } = await import("@/components/product/gallery-viewer");
type Item = Parameters<typeof GalleryViewer>[0]["items"][number];

const ready = { state: "ready" as const, poster: null, durationMs: 9000, renditions: [{ key: "720p", url: "https://img.test/c-720p.mp4", width: 720, height: 1280 }] };
const items: Item[] = [
  { kind: "IMAGE", ref: "https://img.test/front.webp", video: null },
  { kind: "VIDEO", ref: "https://img.test/c.mov", video: ready },
  { kind: "YOUTUBE", ref: "dQw4w9WgXcQ", video: null },
];

const show = (index: number, list = items, onIndexChange = vi.fn()) =>
  render(<GalleryViewer items={list} index={index} onIndexChange={onIndexChange} onClose={() => {}} title="Abaya" />);

describe("GalleryViewer", () => {
  it("shows each kind as itself", () => {
    show(0);
    expect(screen.getByTestId("photo").textContent).toBe("https://img.test/front.webp");
  });

  it("plays a ready video", () => {
    show(1);
    expect(screen.getByTestId("player").textContent).toBe("720p");
    expect(screen.getByText("Item 2 of 3")).toBeTruthy();
  });

  it("embeds a YouTube link", () => {
    show(2);
    expect(screen.getByTestId("youtube").textContent).toBe("dQw4w9WgXcQ");
  });

  it("says a video is still processing rather than showing a dead player", () => {
    show(0, [{ kind: "VIDEO", ref: "https://img.test/c.mov", video: { ...ready, state: "processing", renditions: [] } }]);
    expect(screen.queryByTestId("player")).toBeNull();
    expect(screen.getByText("Still being made playable")).toBeTruthy();
  });

  it("says a video failed, with what to do", () => {
    show(0, [{ kind: "VIDEO", ref: "https://img.test/c.mov", video: { ...ready, state: "failed", renditions: [] } }]);
    expect(screen.getByText(/could not be made playable/)).toBeTruthy();
  });

  it("moves with the thumbnails and wraps with the arrows", () => {
    const onIndexChange = vi.fn();
    show(0, items, onIndexChange);
    fireEvent.click(screen.getByRole("button", { name: "View item 3" }));
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole("button", { name: "Previous item" }));
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
  });
});
