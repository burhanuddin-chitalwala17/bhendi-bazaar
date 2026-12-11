// The one full-screen viewer, as the product page and the editor open it: it wraps, it leaves a
// player's keys alone, and an unplayable video says what that surface's reader should hear.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/components/product/video-player", () => ({
  GALLERY_SLIDE_SIZES: "100vw",
  VideoPlayer: () => <video data-testid="video-player" />,
}));
vi.mock("@/components/product/youtube-embed", () => ({ YouTubeEmbed: () => <div data-testid="youtube-embed" /> }));
vi.mock("@/components/product/youtube-poster", () => ({ YouTubePoster: () => <div /> }));

import { MediaViewer, productViewerItem, type ViewerItem } from "@/components/shared/media-viewer";
import { MEDIA_VIEWER_SHARED_COPY as COPY } from "@/components/shared/shared-copy";

const photo = (n: number) => productViewerItem({ kind: "IMAGE", ref: `/p${n}.jpg` });
const rendition = { key: "720", url: "/v.mp4", width: 720, height: 1280 };
const label = (n: number, total: number) => `Rida, ${n} of ${total}`;

function Harness({ items, start = 0, videoCopy }: { items: ViewerItem[]; start?: number; videoCopy?: { processingTitle: string; failed: string } }) {
  const [index, setIndex] = useState(start);
  return (
    <MediaViewer items={items} index={index} onIndexChange={setIndex} onClose={() => {}} itemLabel={label} title="Rida" videoCopy={videoCopy} />
  );
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
});

describe("MediaViewer", () => {
  it("wraps from the last item to the first and back, by arrow and by key", () => {
    render(<Harness items={[photo(0), photo(1), photo(2)]} start={2} />);
    fireEvent.click(screen.getByRole("button", { name: COPY.next }));
    expect(screen.getByText(COPY.counter(1, 3))).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText(COPY.counter(3, 3))).toBeInTheDocument();
  });

  it("leaves the arrow keys to a focused player", () => {
    const video = productViewerItem({ kind: "VIDEO", ref: "v.mov", state: "ready", renditions: [rendition] });
    render(<Harness items={[photo(0), video]} start={1} />);
    fireEvent.keyDown(screen.getByTestId("video-player"), { key: "ArrowRight" });
    expect(screen.getByText(COPY.counter(2, 2))).toBeInTheDocument();
  });

  it("speaks to a seller by default about a video still on its way", () => {
    render(<Harness items={[productViewerItem({ kind: "VIDEO", ref: "v.mov" })]} />);
    expect(screen.getByText(COPY.processingTitle)).toBeInTheDocument();
    expect(screen.getByText(COPY.processingHint)).toBeInTheDocument();
  });

  it("says only what a surface gives it, so a buyer is not told how a video is processed", () => {
    const copy = { processingTitle: "Video is being prepared", failed: "This video is not available" };
    const { unmount } = render(<Harness items={[productViewerItem({ kind: "VIDEO", ref: "v.mov" })]} videoCopy={copy} />);
    expect(screen.getByText(copy.processingTitle)).toBeInTheDocument();
    expect(screen.queryByText(COPY.processingHint)).toBeNull();
    unmount();
    render(<Harness items={[productViewerItem({ kind: "VIDEO", ref: "v.mov", state: "failed" })]} videoCopy={copy} />);
    expect(screen.getByText(copy.failed)).toBeInTheDocument();
  });
});
