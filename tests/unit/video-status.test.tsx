/**
 * A video added to a product's gallery but not yet saved used to read "Processing" for good: the
 * editor only knew a video's state from the saved gallery. It now asks the server, which knows
 * from the asset, until the video is done (video-hosting spec R3).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { ZodError } from "zod";

const repo = { findByRef: vi.fn(), findForOrg: vi.fn() };
vi.mock("@server/catalog/media-asset.repository", () => ({ mediaAssetRepository: repo }));
vi.mock("@server/catalog/media-asset.read.repository", () => ({ mediaAssetReadRepository: repo }));

const statuses = vi.fn();
vi.mock("@/components/product/videoStatusApiClient", () => ({ videoStatusApiClient: { statuses } }));

vi.mock("@/components/shared/LazyMediaViewer", () => ({
  LazyMediaViewer: ({ index, items }: { index: number | null; items: { kind: string; src: string; state: string | null }[] }) =>
    index === null ? null : (
      <div role="dialog">{`showing ${items[index].kind} ${items[index].src} ${items[index].state} of ${items.length}`}</div>
    ),
}));

const { videoStatusService } = await import("@server/catalog/video-status.service");
const { videoStatusQuerySchema } = await import("@/lib/validation/schemas/media-library.schema");
const { useVideoStatuses, VIDEO_STATUS_POLL_MS } = await import("@/hooks/product/useVideoStatuses");
const { ProductMediaManager } = await import("@/components/product/product-media-manager");

const VIDEO = "https://img.test/org/ab/clip.mov";
const PHOTO = "https://img.test/org/ab/front.webp";
const OTHER_PHOTO = "https://img.test/org/ab/side.webp";

beforeEach(() => vi.clearAllMocks());

describe("videoStatusService", () => {
  it("answers this org's video with its gallery state and the worker's poster", async () => {
    repo.findByRef.mockResolvedValue({ id: "v1", ref: VIDEO, state: "READY" });
    repo.findForOrg.mockResolvedValue({
      ref: VIDEO,
      state: "READY",
      durationMs: 12_000,
      derivatives: [
        { ref: "https://img.test/org/ab/clip-poster.jpg", width: 720, height: 1280, transform: { kind: "poster" } },
        { ref: "https://img.test/org/ab/clip-720p.mp4", width: 720, height: 1280, transform: { kind: "rendition", key: "720p" } },
      ],
      posterAsset: null,
    });
    await expect(videoStatusService.statuses("org-1", [VIDEO])).resolves.toEqual([
      {
        ref: VIDEO,
        state: "ready",
        poster: "https://img.test/org/ab/clip-poster.jpg",
        renditions: [{ key: "720p", url: "https://img.test/org/ab/clip-720p.mp4", width: 720, height: 1280 }],
        durationMs: 12_000,
      },
    ]);
    expect(repo.findForOrg).toHaveBeenCalledWith("org-1", "v1");
  });

  it("leaves out a URL that is no video, or another org's", async () => {
    repo.findByRef.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "v2", ref: VIDEO, state: "READY" });
    repo.findForOrg.mockResolvedValue(null);
    await expect(videoStatusService.statuses("org-1", ["https://img.test/x.mov", VIDEO])).resolves.toEqual([]);
  });
});

describe("videoStatusQuerySchema", () => {
  it("asks each URL once and at most a gallery's worth", () => {
    expect(videoStatusQuerySchema.parse({ refs: [VIDEO, VIDEO] }).refs).toEqual([VIDEO]);
    expect(() => videoStatusQuerySchema.parse({ refs: [] })).toThrow(ZodError);
    expect(() => videoStatusQuerySchema.parse({ refs: Array.from({ length: 11 }, (_, i) => `${VIDEO}?${i}`) })).toThrow(ZodError);
  });
});

describe("useVideoStatuses", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asks again while a video is processing, and stops once it is ready", async () => {
    statuses
      .mockResolvedValueOnce([{ ref: VIDEO, state: "processing", poster: null }])
      .mockResolvedValueOnce([{ ref: VIDEO, state: "ready", poster: null }]);
    const { result } = renderHook(() => useVideoStatuses("/api/org/o1/media/video-status", [VIDEO]));
    await act(async () => {});
    expect(result.current.get(VIDEO)?.state).toBe("processing");

    await act(async () => vi.advanceTimersByTimeAsync(VIDEO_STATUS_POLL_MS));
    expect(result.current.get(VIDEO)?.state).toBe("ready");

    await act(async () => vi.advanceTimersByTimeAsync(VIDEO_STATUS_POLL_MS * 3));
    expect(statuses).toHaveBeenCalledTimes(2);
  });

  it("waits while the tab is hidden, then asks once it is back", async () => {
    const shown = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    statuses.mockResolvedValue([{ ref: VIDEO, state: "ready", poster: null }]);
    renderHook(() => useVideoStatuses("/api/org/o1/media/video-status", [VIDEO]));
    await act(async () => vi.advanceTimersByTimeAsync(VIDEO_STATUS_POLL_MS * 3));
    expect(statuses).not.toHaveBeenCalled();

    shown.mockReturnValue("visible");
    await act(async () => vi.advanceTimersByTimeAsync(VIDEO_STATUS_POLL_MS));
    expect(statuses).toHaveBeenCalledTimes(1);
    shown.mockRestore();
  });

  it("asks nothing without a route or a video", async () => {
    renderHook(() => useVideoStatuses(undefined, [VIDEO]));
    renderHook(() => useVideoStatuses("/api/org/o1/media/video-status", []));
    await act(async () => vi.advanceTimersByTimeAsync(VIDEO_STATUS_POLL_MS));
    expect(statuses).not.toHaveBeenCalled();
  });
});

describe("ProductMediaManager", () => {
  const endpoints = { token: "/t", confirm: "/c", videoStatus: "/api/org/o1/media/video-status" };
  const gallery = [
    { kind: "IMAGE" as const, ref: PHOTO, isThumbnail: true, slot: null },
    { kind: "IMAGE" as const, ref: OTHER_PHOTO, isThumbnail: false, slot: null },
    { kind: "VIDEO" as const, ref: VIDEO, isThumbnail: false, slot: null },
  ];

  it("shows a video that is not saved yet as ready once the server says so", async () => {
    statuses.mockResolvedValue([{ ref: VIDEO, state: "ready", poster: null }]);
    render(<ProductMediaManager value={gallery} onChange={() => {}} endpoints={endpoints} shotList={[]} savedMedia={[]} />);
    await waitFor(() => expect(screen.queryByText("Processing")).toBeNull());
    expect(statuses).toHaveBeenCalledWith(endpoints.videoStatus, [VIDEO], expect.anything());
  });

  it("does not ask about a video the saved gallery already has as ready", async () => {
    render(
      <ProductMediaManager
        value={gallery}
        onChange={() => {}}
        endpoints={endpoints}
        shotList={[]}
        savedMedia={[{ ref: VIDEO, poster: null, state: "ready", renditions: [], durationMs: null }]}
      />,
    );
    await act(async () => {});
    expect(statuses).not.toHaveBeenCalled();
  });

  it("opens the full view on the tapped photo, over the whole gallery", () => {
    statuses.mockResolvedValue([]);
    render(<ProductMediaManager value={gallery} onChange={() => {}} endpoints={endpoints} shotList={[]} savedMedia={[]} />);
    fireEvent.click(screen.getAllByRole("button", { name: "View full image" })[1]);
    expect(screen.getByRole("dialog").textContent).toBe(`showing IMAGE ${OTHER_PHOTO} null of 3`);
  });

  it("opens the full view on a video too", () => {
    statuses.mockResolvedValue([]);
    render(<ProductMediaManager value={gallery} onChange={() => {}} endpoints={endpoints} shotList={[]} savedMedia={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Play video full screen" }));
    expect(screen.getByRole("dialog").textContent).toBe(`showing VIDEO ${VIDEO} processing of 3`);
  });

  it("keeps the YouTube field folded until the Add sheet asks for it", async () => {
    statuses.mockResolvedValue([]);
    render(<ProductMediaManager value={gallery} onChange={() => {}} endpoints={endpoints} shotList={[]} savedMedia={[]} />);
    expect(screen.queryByRole("textbox", { name: "YouTube link" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(await screen.findByRole("button", { name: /Add YouTube link/ }));
    expect(screen.getByRole("textbox", { name: "YouTube link" })).toBeInTheDocument();
  });
});
