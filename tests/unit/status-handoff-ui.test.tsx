/**
 * The Status handoff page's leaf reads as whatsapp-status-kit ux.md wrote it (spec A2, A3, A4; TRD Test plan:
 * `canShare` false → Download and QR shown). The share sheet itself is the phone's, walked by hand (TRD Test plan).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { StatusHandoff } from "@/components/social/status-handoff";
import { STATUS_HANDOFF_COPY as C } from "@/components/social/social-copy";
import { orgMediaApiClient } from "@/components/org/orgMediaApiClient";
import { mediaFilesApiClient } from "@/components/org/mediaFilesApiClient";
import { postsApiClient } from "@/components/social/postsApiClient";
import { POST_DESTINATION_STATE, STATUS_FILE_KIND, type StatusHandoffDTO } from "@server/social/post.types";

const CAPTION = "New Eid abayas in, from ₹1,499.\nDM to order.";
const handoff = (over: Partial<StatusHandoffDTO["status"]> = {}): StatusHandoffDTO => ({
  status: { postId: "post_1", state: POST_DESTINATION_STATE.READY, missed: false, dueAt: "2026-11-27T12:30:00.000Z", ...over },
  caption: CAPTION,
  files: [{ assetId: "rend_1", kind: STATUS_FILE_KIND.PICTURE, previewUrl: "https://img.example/rend_1.jpg" }],
  readyPostIds: ["post_1"],
});
const QR = <svg data-testid="qr" />;
const show = (dto = handoff(), extra: { step?: { at: number; of: number }; nextHref?: string } = {}) =>
  render(<StatusHandoff orgId="org_1" handoff={dto} qr={QR} step={extra.step ?? null} nextHref={extra.nextHref ?? null} homeHref="/org/org_1" />);

const writeText = vi.fn(async () => undefined);
const share = vi.fn<(data: ShareData) => Promise<void>>();

function phoneCanShare(can: boolean) {
  const define = (key: string, value: unknown) => Object.defineProperty(navigator, key, { value, configurable: true, writable: true });
  define("clipboard", { writeText });
  define("share", can ? share : undefined);
  define("canShare", can ? () => true : undefined);
}

beforeEach(() => {
  writeText.mockClear();
  share.mockReset();
  vi.spyOn(orgMediaApiClient, "downloadLinks").mockResolvedValue({
    files: [{ id: "rend_1", url: "https://bucket.example/rend_1.jpg?sig", filename: "zara-rend_1.jpg", bytes: 3 }],
    noFile: [],
    totalBytes: 3,
  });
  vi.spyOn(mediaFilesApiClient, "open").mockImplementation(async () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }).stream());
});
afterEach(() => vi.restoreAllMocks());

describe("on a phone that can share files (spec A2)", () => {
  it("copies the caption first, then hands WhatsApp the picture and the caption", async () => {
    phoneCanShare(true);
    share.mockResolvedValue(undefined);
    show();
    const button = await screen.findByRole("button", { name: C.share });
    await waitFor(() => expect(button).not.toHaveAttribute("aria-busy"));
    await act(async () => fireEvent.click(button));

    expect(writeText).toHaveBeenCalledWith(CAPTION);
    expect(writeText.mock.invocationCallOrder[0]).toBeLessThan(share.mock.invocationCallOrder[0]);
    const sent = share.mock.calls[0][0];
    expect(sent.text).toBe(CAPTION);
    expect(sent.files?.map((f) => [f.name, f.type])).toEqual([["zara-rend_1.jpg", "image/jpeg"]]);
    // Back from sharing: the page leads with "I've posted it"; Share again is secondary.
    expect(await screen.findByRole("button", { name: C.shareAgain })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: C.share })).not.toBeInTheDocument();
    expect(screen.queryByTestId("qr")).not.toBeInTheDocument();
  });

  it("changes nothing when the share sheet is cancelled", async () => {
    phoneCanShare(true);
    share.mockRejectedValue(new DOMException("cancelled", "AbortError"));
    show();
    const button = await screen.findByRole("button", { name: C.share });
    await waitFor(() => expect(button).not.toHaveAttribute("aria-busy"));
    await act(async () => fireEvent.click(button));
    expect(await screen.findByRole("button", { name: C.share })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: C.shareAgain })).not.toBeInTheDocument();
  });
  it("falls back to Download, without the QR, when the phone refuses the share", async () => {
    phoneCanShare(true);
    share.mockRejectedValue(new DOMException("not allowed", "NotAllowedError"));
    show();
    const button = await screen.findByRole("button", { name: C.share });
    await waitFor(() => expect(button).not.toHaveAttribute("aria-busy"));
    await act(async () => fireEvent.click(button));
    expect(await screen.findByRole("link", { name: C.download })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: C.share })).not.toBeInTheDocument();
    expect(screen.queryByTestId("qr")).not.toBeInTheDocument();
  });

  it("falls back to Download, without the QR, when the files didn't load on the phone", async () => {
    phoneCanShare(true);
    vi.mocked(mediaFilesApiClient.open).mockRejectedValue(new Error("offline"));
    show();
    expect(await screen.findByRole("link", { name: C.download })).toBeInTheDocument();
    expect(screen.queryByTestId("qr")).not.toBeInTheDocument();
  });
});

describe("where files can't be shared (spec A3)", () => {
  it("offers Download picture, Copy caption and the QR to open it on the phone", async () => {
    phoneCanShare(false);
    show();
    expect(await screen.findByTestId("qr")).toBeInTheDocument();
    expect(screen.getByText(C.openOnPhone)).toBeInTheDocument();
    const download = screen.getByRole("link", { name: C.download });
    expect(download).toHaveAttribute("href", "/api/org/org_1/media/rend_1/download");
    expect(screen.queryByRole("button", { name: C.share })).not.toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: C.copyCaption })));
    expect(writeText).toHaveBeenCalledWith(CAPTION);
    expect(screen.getByRole("button", { name: C.copied })).toBeInTheDocument();
  });

  it("names a video as a video, and shows its mark when it has no poster yet", async () => {
    phoneCanShare(false);
    const dto = { ...handoff(), files: [{ assetId: "vid_1", kind: STATUS_FILE_KIND.VIDEO, previewUrl: null }] };
    show(dto);
    expect(await screen.findByRole("link", { name: C.downloadVideo })).toHaveAttribute("href", "/api/org/org_1/media/vid_1/download");
    expect(screen.getByLabelText(C.videoAlt(1))).toBeInTheDocument();
  });
});

describe("the shop's word (spec A4)", () => {
  it("\"I've posted it\" turns it Published", async () => {
    phoneCanShare(false);
    const marked = vi.spyOn(postsApiClient, "markStatusPosted").mockResolvedValue({
      status: { ...handoff().status, state: POST_DESTINATION_STATE.PUBLISHED },
    });
    show();
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: C.posted })));
    expect(marked).toHaveBeenCalledWith("org_1", "post_1");
    expect(await screen.findByText(C.postedDone)).toBeInTheDocument();
  });

  it("a day past its time reads Not posted, still shareable, with Mark as skipped", async () => {
    phoneCanShare(true);
    show(handoff({ missed: true }));
    expect(screen.getByText(/^Not posted · was due /)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: C.share })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: C.more })).toBeInTheDocument();
  });

  it("an unmissed Status has no Mark as skipped", async () => {
    phoneCanShare(true);
    show();
    await screen.findByRole("button", { name: C.share });
    expect(screen.queryByRole("button", { name: C.more })).not.toBeInTheDocument();
  });
});

describe("several due at once (journey 2)", () => {
  it("steps through them: 1 of 2, Next", () => {
    phoneCanShare(true);
    show(handoff(), { step: { at: 1, of: 2 }, nextHref: "/org/org_1/posts/post_2/status" });
    expect(screen.getByText(C.step(1, 2))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: C.next })).toHaveAttribute("href", "/org/org_1/posts/post_2/status");
  });
});
