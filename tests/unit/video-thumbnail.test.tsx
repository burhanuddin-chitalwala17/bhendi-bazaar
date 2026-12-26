/**
 * The video line's small picture (video-input D4): one frame of the picked file, drawn on the phone. The `<video>` and the canvas
 * are stubbed; a real frame needs a browser with a codec.
 */
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawVideoFrame } from "@/components/listing/video/video-thumbnail";
import { VideoLineView } from "@/components/listing/video/VideoLineView";
import { LINE } from "@/components/listing/video/video-line";
import { VIDEO_COPY } from "@/components/listing/video/video-copy";

const revoked: string[] = [];
let drawn = 0;
let canvasContext: object | null;
let dataUrl = "data:image/jpeg;base64,AAAA";

beforeEach(() => {
  revoked.length = 0;
  drawn = 0;
  canvasContext = { drawImage: () => void drawn++ };
  dataUrl = "data:image/jpeg;base64,AAAA";
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:clip", revokeObjectURL: (u: string) => void revoked.push(u) }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => canvasContext as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => dataUrl);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Stands in for the browser's decoder: loads, then answers the seek. */
function stubVideo(opts: { width?: number; height?: number; duration?: number; fail?: boolean; never?: boolean }) {
  const real = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
    const el = real(tag);
    if (tag !== "video") return el;
    Object.defineProperty(el, "videoWidth", { value: opts.width ?? 160 });
    Object.defineProperty(el, "videoHeight", { value: opts.height ?? 90 });
    Object.defineProperty(el, "duration", { value: opts.duration ?? 10 });
    let src = "";
    Object.defineProperty(el, "src", { get: () => src, set: (v: string) => { src = v; if (opts.never) return; queueMicrotask(() => (opts.fail ? el.onerror?.(new Event("error")) : el.onloadeddata?.(new Event("loadeddata")))); } });
    let time = 0;
    Object.defineProperty(el, "currentTime", { get: () => time, set: (v: number) => { time = v; queueMicrotask(() => el.onseeked?.(new Event("seeked"))); } });
    return el;
  }) as never);
}

describe("D4 thumbnail on the phone", () => {
  it("TH1 draws one frame of the file to a small picture and revokes the file's link", async () => {
    stubVideo({});
    const picture = await drawVideoFrame(new File([new Uint8Array(4)], "a.mp4", { type: "video/mp4" }));
    expect(picture).toBe(dataUrl);
    expect(drawn).toBe(1);
    expect(revoked).toEqual(["blob:clip"]);
  });

  it("TH2 a file the browser cannot open answers null and still revokes the link", async () => {
    stubVideo({ fail: true });
    expect(await drawVideoFrame(new File([], "a.mp4"))).toBeNull();
    expect(revoked).toEqual(["blob:clip"]);
  });

  it("TH3 a browser with no object links answers null without throwing", async () => {
    vi.stubGlobal("URL", Object.assign(function () {}, { createObjectURL: undefined }));
    expect(await drawVideoFrame(new File([], "a.mp4"))).toBeNull();
  });

  it("TH4 a decoder that never answers is given up on, and the link revoked", async () => {
    stubVideo({ never: true });
    expect(await drawVideoFrame(new File([], "a.mp4"), 10)).toBeNull();
    expect(revoked).toEqual(["blob:clip"]);
  });

  it("TH5 no canvas context, or a canvas that gives no picture, answers null", async () => {
    stubVideo({});
    canvasContext = null;
    expect(await drawVideoFrame(new File([], "a.mp4"))).toBeNull();
    canvasContext = { drawImage: () => undefined };
    dataUrl = "data:,";
    expect(await drawVideoFrame(new File([], "a.mp4"))).toBeNull();
  });

  it("TH6 a video with no picture size (audio only) answers null", async () => {
    stubVideo({ width: 0, height: 0 });
    expect(await drawVideoFrame(new File([], "a.mp4"))).toBeNull();
  });

  it("TH7 the line shows the picture when it has one and the icon when it has not", () => {
    const view = (thumbnail: string | null) => <VideoLineView line={{ kind: LINE.UPLOADING, percent: 10, minutes: null, resumed: false }} thumbnail={thumbnail} announceRead={false} onCancel={() => {}} onTryAgain={() => {}} onPickAnother={() => {}} onAddPhotos={() => {}} />;
    const { rerender } = render(view("data:image/jpeg;base64,AAAA"));
    expect(screen.getByRole("img", { name: VIDEO_COPY.line.thumbnailPicture })).toHaveAttribute("src", "data:image/jpeg;base64,AAAA");
    rerender(view(null));
    expect(screen.queryByRole("img", { name: VIDEO_COPY.line.thumbnailPicture })).not.toBeInTheDocument();
    expect(screen.getByLabelText(VIDEO_COPY.line.thumbnail)).toBeInTheDocument();
  });
});
