/**
 * "Add a video instead" on the phone (video-input U4): D1's link, D2's sheet, D3's upload with Cancel, D4's line. The picker's length
 * reading, the compression, the file input and the routes are stubbed; a real camera, a real encode and a real upload need a phone.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import { createVideoStore, memoryVideoBackend } from "@/lib/offline/video-store";
import type { VideoReadDTO } from "@server/content/video/video.types";
import { VIDEO_COPY } from "@/components/listing/video/video-copy";

let signedIn = "user-1";
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => signedIn }));

const calls: string[] = [];
let createError: Error | null = null;
let readReplies: Array<VideoReadDTO | null> = [];
let cancelReply = { cancelled: true };
const read = (over: Partial<VideoReadDTO> = {}): VideoReadDTO => ({
  id: "r1", productId: "p1", state: "QUEUED", failure: null, attempt: 1, showToBuyers: false, seen: null, text: null, numbers: [], partial: false,
  contactHeard: false, frames: [], expiresAt: null, used: false, expired: false, gallery: null, ...over,
});
vi.mock("@/components/listing/video/videoApiClient", () => ({
  videoApiClient: {
    create: vi.fn(async (...args: unknown[]) => {
      calls.push(`create:${JSON.stringify(args[2])}`);
      if (createError) throw createError;
      return { readId: "r1", state: "WAITING_UPLOAD", partBytes: 10, partCount: 1 };
    }),
    parts: vi.fn(async (_o: string, _p: string, _r: string, numbers: number[]) => ({ links: [{ partNumber: numbers[0], url: `https://store/${numbers[0]}` }], received: [], restarted: false })),
    putPart: vi.fn(async (url: string) => void calls.push(`put:${url}`)),
    uploaded: vi.fn(async () => (calls.push("uploaded"), read({ state: "QUEUED" }))),
    read: vi.fn(async () => read({ state: "WAITING_UPLOAD" })),
    latest: vi.fn(async () => (readReplies.length > 0 ? readReplies.shift()! : null)),
    cancel: vi.fn(async () => (calls.push("cancel"), cancelReply)),
    retry: vi.fn(async () => read()),
  },
}));
vi.mock("@server/content/video/video.constants", async (original) => ({ ...(await original<object>()), VIDEO_PART_BYTES: 1_000 }));

const { useVideoAdd } = await import("@/components/listing/video/useVideoAdd");
const { VideoLink } = await import("@/components/listing/video/VideoLink");

let store = createVideoStore(memoryVideoBackend());
let online = true;
let usage: Parameters<typeof useVideoAdd>[0]["usage"] = null;
let ensure: () => Promise<{ kind: "ready"; id: string } | { kind: "offline" } | { kind: "blocked" }> = async () => ({ kind: "ready", id: "p1" });
let lengthMs = 42_000;
let hasPhotos = false;
let thumbnailOf: (file: File) => Promise<string | null> = async () => null;
const addPhotos = vi.fn();
const noUsage = { today: 1, thisMonth: 1, dailyLimit: 50, monthlyLimit: 600, dayLeft: 49, monthLeft: 599, left: 49, limitedBy: "day", showCount: false, standing: null } as const;

function Harness({ counts = true }: { counts?: boolean }) {
  const add = useVideoAdd({
    orgId: "org-1", team: false, online, enabled: true, productId: "p1", ensure, usage, hasPhotos, store,
    readDuration: async () => lengthMs, canShrink: () => false, thumbnailOf: (file) => thumbnailOf(file), pollMs: { fast: 20, slow: 20 }, wayOn: VIDEO_COPY.link.formWayOn,
  });
  return <VideoLink add={add} counts={counts} onAddPhotos={addPhotos} />;
}

beforeEach(() => {
  calls.length = 0;
  createError = null;
  readReplies = [];
  cancelReply = { cancelled: true };
  store = createVideoStore(memoryVideoBackend());
  online = true;
  usage = { ...noUsage };
  ensure = async () => ({ kind: "ready", id: "p1" });
  lengthMs = 42_000;
  hasPhotos = false;
  thumbnailOf = async () => null;
  signedIn = "user-1";
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
});
afterEach(() => vi.unstubAllGlobals());

const clip = (over: Partial<{ name: string; type: string; size: number }> = {}) => {
  const f = new File([new Uint8Array(over.size ?? 25)], over.name ?? "a.mp4", { type: over.type ?? "video/mp4" });
  return f;
};
const open = async () => {
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: new RegExp(`${VIDEO_COPY.link.first}|${VIDEO_COPY.link.too}`) })));
};
const choose = async (...files: File[]) => {
  await act(async () => void fireEvent.change(await screen.findByTestId("video-pick-input"), { target: { files } }));
};
const useIt = async () => {
  await act(async () => void fireEvent.click(await screen.findByRole("button", { name: VIDEO_COPY.sheet.useIt })));
};

describe("D1: the link (A1)", () => {
  it("reads 'Add a video instead' with its hint, and 'Add a video too' once photos are in (A1)", () => {
    const { unmount } = render(<Harness />);
    expect(screen.getByRole("button", { name: /Add a video instead/ })).toHaveTextContent(VIDEO_COPY.link.hint);
    unmount();
    hasPhotos = true;
    render(<Harness />);
    expect(screen.getByRole("button", { name: VIDEO_COPY.link.too })).toBeInTheDocument();
  });

  it("says a browser that cannot hand on a file cannot add one, and opens nothing (A1)", async () => {
    vi.stubGlobal("URL", Object.assign(function () {}, { createObjectURL: undefined }));
    render(<Harness />);
    await open();
    expect(screen.getByText(VIDEO_COPY.link.unsupported)).toBeInTheDocument();
    expect(screen.queryByText(VIDEO_COPY.sheet.title)).not.toBeInTheDocument();
  });

  it("says a day's limit reached in the assistant's words with the form's way on, and opens no sheet (A9)", async () => {
    usage = { ...noUsage, standing: { reason: "SHOP_DAY" as never, until: null } };
    render(<Harness />);
    await open();
    expect(screen.getByText(/used today's 50/)).toHaveTextContent(VIDEO_COPY.link.formWayOn);
    expect(screen.queryByText(VIDEO_COPY.sheet.title)).not.toBeInTheDocument();
  });
});

describe("D2: the sheet (A1, A2)", () => {
  it("refuses 2:00 before anything is sent, in the signed-off words, and sends nothing (A1)", async () => {
    lengthMs = 120_000;
    render(<Harness />);
    await open();
    await choose(clip());
    expect(await screen.findByText(VIDEO_COPY.sheet.tooLong("2:00"))).toBeInTheDocument();
    expect(calls).toEqual([]);
    expect(screen.queryByRole("button", { name: VIDEO_COPY.sheet.useIt })).not.toBeInTheDocument();
  });

  it("shows 90.4 s as 1:31 and refuses it (A1)", async () => {
    lengthMs = 90_400;
    render(<Harness />);
    await open();
    await choose(clip());
    expect(await screen.findByText(VIDEO_COPY.sheet.tooLong("1:31"))).toBeInTheDocument();
  });

  it("refuses a file that is not a video and one over 200 MB (A1)", async () => {
    render(<Harness />);
    await open();
    await choose(clip({ name: "a.png", type: "image/png" }));
    expect(await screen.findByText(VIDEO_COPY.sheet.notVideo)).toBeInTheDocument();
    const big = clip();
    Object.defineProperty(big, "size", { value: 201 * 1024 * 1024 });
    await choose(big);
    expect(await screen.findByText(VIDEO_COPY.sheet.tooBig(201))).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("uses only the first of several and says so (A1)", async () => {
    render(<Harness />);
    await open();
    await choose(clip(), clip({ name: "b.mp4" }));
    expect(await screen.findByText(VIDEO_COPY.sheet.oneAtATime)).toBeInTheDocument();
    expect(await screen.findByText(VIDEO_COPY.sheet.yourVideo("0:42"))).toBeInTheDocument();
  });

  it("previews the length and the data line, with 'shown to buyers' off and its words; on, it warns (A2)", async () => {
    render(<Harness />);
    await open();
    await choose(clip());
    expect(await screen.findByText(VIDEO_COPY.sheet.yourVideo("0:42"))).toBeInTheDocument();
    expect(screen.getByText(/About 1 MB of data\./)).toBeInTheDocument();
    expect(screen.getByText(VIDEO_COPY.sheet.showOff)).toBeInTheDocument();
    expect(screen.getByText(/Your video is sent to our AI provider to write a suggestion\. It counts as one of today's 50\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: VIDEO_COPY.sheet.showToBuyers }));
    expect(screen.getByText(VIDEO_COPY.sheet.showOn)).toBeInTheDocument();
  });

  it("leaves out 'It counts as one of today's 50' on a product already counted today (A2)", async () => {
    render(<Harness counts={false} />);
    await open();
    await choose(clip());
    await screen.findByText(VIDEO_COPY.sheet.yourVideo("0:42"));
    expect(screen.getByText(VIDEO_COPY.sheet.provider)).toBeInTheDocument();
    expect(screen.queryByText(/counts as one of/)).not.toBeInTheDocument();
  });

  it("offline, Use this video says so and keeps the video in the sheet (A2)", async () => {
    online = false;
    render(<Harness />);
    await open();
    await choose(clip());
    await useIt();
    expect(screen.getByText(VIDEO_COPY.sheet.offline)).toBeInTheDocument();
    expect(calls).toEqual([]);
    expect(screen.getByText(VIDEO_COPY.sheet.yourVideo("0:42"))).toBeInTheDocument();
  });
});

describe("D3: the upload (A2, A3)", () => {
  it("creates the read with its ask id, sends the parts in order, finishes, and then the line says it is being watched (A2, A3)", async () => {
    const { videoApiClient: api } = await import("@/components/listing/video/videoApiClient");
    // The server answers "reading" once the video is up, and nothing before.
    vi.mocked(api.latest).mockImplementation(async () => (calls.includes("uploaded") ? read({ state: "READING" }) : null));
    render(<Harness />);
    await open();
    await choose(clip({ size: 2_500 }));
    await useIt();
    await screen.findByText(VIDEO_COPY.line.watching);
    expect(calls[0]).toMatch(/^create:.*"mime":"video\/mp4".*"durationMs":42000.*"bytes":2500.*"showToBuyers":false/);
    expect(calls.filter((c) => c.startsWith("put:"))).toEqual(["put:https://store/1", "put:https://store/2", "put:https://store/3"]);
    expect(calls.at(-1)).toBe("uploaded");
    expect(screen.getByText(VIDEO_COPY.line.watchingLead)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: VIDEO_COPY.line.cancel })).not.toBeInTheDocument();
    expect(await store.get("user-1", "p1")).toBeDefined();
    vi.mocked(api.latest).mockImplementation(async () => (readReplies.length > 0 ? readReplies.shift()! : null));
  });

  it("still sends where AbortSignal.any is missing (older iPhones)", async () => {
    const original = AbortSignal.any;
    Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true, writable: true });
    expect(typeof AbortSignal.any).toBe("undefined");
    try {
      render(<Harness />);
      await open();
      await choose(clip({ size: 2_500 }));
      await useIt();
      await waitFor(() => expect(calls).toContain("uploaded"));
      expect(calls.some((c) => c.startsWith("put:"))).toBe(true);
    } finally {
      Object.defineProperty(AbortSignal, "any", { value: original, configurable: true, writable: true });
    }
  });

  it("mints a new ask id for each tap (D3)", async () => {
    createError = new ApiError("nope", 409);
    render(<Harness />);
    await open();
    await choose(clip());
    await useIt();
    await screen.findByText("nope");
    await useIt();
    await waitFor(() => expect(calls.filter((c) => c.startsWith("create:"))).toHaveLength(2));
    const ids = calls.map((c) => /"askId":"([^"]+)"/.exec(c)?.[1]);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("a refusal at create keeps the sheet open with the server's words, sends no data and leaves nothing on the phone (A9)", async () => {
    createError = new ApiError("Write it for me is paused until 1 January.", 503);
    render(<Harness />);
    await open();
    await choose(clip());
    await useIt();
    expect(await screen.findByText("Write it for me is paused until 1 January.")).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith("put:"))).toBe(false);
    expect(await store.get("user-1", "p1")).toBeUndefined();
  });

  it("shows the line with a bar and Cancel while it is going, and Cancel releases the read and the file (D3)", async () => {
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    let release: () => void = () => undefined;
    vi.mocked(videoApiClient.putPart).mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    render(<Harness />);
    await open();
    await choose(clip({ size: 2_500 }));
    await useIt();
    expect(await screen.findByText(/Uploading your video · \d+%/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: VIDEO_COPY.line.cancel })));
    await waitFor(() => expect(calls).toContain("cancel"));
    expect(screen.queryByTestId("video-line")).not.toBeInTheDocument();
    expect(await store.get("user-1", "p1")).toBeUndefined();
    await act(async () => release());
    expect(calls).not.toContain("uploaded");
  });

  it("D4: the line shows a picture of the picked video once the phone has drawn it, and the upload never waits for it", async () => {
    let draw: (picture: string | null) => void = () => undefined;
    thumbnailOf = () => new Promise((resolve) => (draw = resolve));
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    vi.mocked(videoApiClient.putPart).mockImplementationOnce(() => new Promise<void>(() => undefined));
    render(<Harness />);
    await open();
    await choose(clip({ size: 2_500 }));
    await useIt();
    await screen.findByText(/Uploading your video/);
    expect(videoApiClient.putPart).toHaveBeenCalled();
    expect(screen.queryByRole("img", { name: VIDEO_COPY.line.thumbnailPicture })).not.toBeInTheDocument();
    await act(async () => draw("data:image/jpeg;base64,AAAA"));
    expect(screen.getByRole("img", { name: VIDEO_COPY.line.thumbnailPicture })).toHaveAttribute("src", "data:image/jpeg;base64,AAAA");
  });

  it("D4: a picture that cannot be drawn keeps the icon and the upload goes on", async () => {
    thumbnailOf = async () => {
      throw new Error("no canvas");
    };
    render(<Harness />);
    await open();
    await choose(clip({ size: 25 }));
    await useIt();
    await waitFor(() => expect(calls).toContain("uploaded"));
    expect(screen.queryByRole("img", { name: VIDEO_COPY.line.thumbnailPicture })).not.toBeInTheDocument();
  });

  it("a Cancel that loses to a racing 'uploaded' carries on to watching (D3)", async () => {
    cancelReply = { cancelled: false };
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    vi.mocked(videoApiClient.putPart).mockImplementationOnce(() => new Promise<void>(() => undefined));
    const { videoApiClient: api } = await import("@/components/listing/video/videoApiClient");
    vi.mocked(api.latest).mockImplementation(async () => (calls.includes("cancel") ? read({ state: "QUEUED" }) : null));
    render(<Harness />);
    await open();
    await choose(clip({ size: 2_500 }));
    await useIt();
    await screen.findByText(/Uploading your video/);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: VIDEO_COPY.line.cancel })));
    expect(await screen.findByText(VIDEO_COPY.line.watching)).toBeInTheDocument();
    vi.mocked(api.latest).mockImplementation(async () => (readReplies.length > 0 ? readReplies.shift()! : null));
  });

  it("with the connection gone it says the upload is paused and carries on when it is back (A2)", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    try {
      render(<Harness />);
      await open();
      await choose(clip({ size: 25 }));
      await useIt();
      expect(await screen.findByText(VIDEO_COPY.line.paused)).toBeInTheDocument();
      expect(calls.some((c) => c.startsWith("put:"))).toBe(false);
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
      await act(async () => void window.dispatchEvent(new Event("online")));
      await waitFor(() => expect(calls).toContain("uploaded"));
      expect(calls.some((c) => c.startsWith("put:"))).toBe(true);
    } finally {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    }
  });

  it("picks an interrupted upload up from the phone's store when the product is opened, saying so (A2)", async () => {
    await store.put({ userId: "user-1", productId: "p1", blob: new Blob([new Uint8Array(25)]), mime: "video/mp4", durationMs: 42_000, showToBuyers: false, askId: "a1" });
    await store.patch("user-1", "p1", { readId: "r1" });
    render(<Harness />);
    await waitFor(() => expect(calls).toContain("uploaded"));
    expect(calls.some((c) => c.startsWith("create:"))).toBe(false);
  });
});

describe("D4: watching (A3)", () => {
  it("says the read is ready, in the line, and announces it", async () => {
    readReplies = [read({ state: "DONE" })];
    render(<Harness />);
    expect(await screen.findByText(VIDEO_COPY.line.ready)).toBeInTheDocument();
    expect(screen.getByText(VIDEO_COPY.line.announceRead)).toBeInTheDocument();
  });

  it("says a read that failed for a passing reason, with Try again and Add photos instead", async () => {
    readReplies = [read({ state: "FAILED_PASSING" })];
    render(<Harness />);
    expect(await screen.findByText(VIDEO_COPY.line.couldNotRead)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: VIDEO_COPY.line.addPhotosInstead }));
    expect(addPhotos).toHaveBeenCalled();
  });

  it("while it is watched, a tap on the link says 'still being read' and opens no sheet (A3)", async () => {
    readReplies = [read({ state: "READING" })];
    render(<Harness />);
    await screen.findByText(VIDEO_COPY.line.watching);
    await open();
    expect(screen.getByText(VIDEO_COPY.link.stillRead)).toBeInTheDocument();
    expect(screen.queryByText(VIDEO_COPY.sheet.title)).not.toBeInTheDocument();
  });

  it("shows no line for a read used or expired (A3)", async () => {
    readReplies = [read({ state: "DONE", used: true })];
    render(<Harness />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Add a video/ })).toBeInTheDocument());
    expect(screen.queryByTestId("video-line")).not.toBeInTheDocument();
  });
});

describe("review fixes (A2, A3)", () => {
  it("a read already finished when the product opens shows no 'Watching' line, and the phone lets go of the file (A3)", async () => {
    await store.put({ userId: "user-1", productId: "p1", blob: new Blob([new Uint8Array(25)]), mime: "video/mp4", durationMs: 42_000, showToBuyers: false, askId: "a1" });
    await store.patch("user-1", "p1", { readId: "r1" });
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    vi.mocked(videoApiClient.read).mockResolvedValueOnce(read({ state: "DONE", used: true }));
    render(<Harness />);
    await waitFor(async () => expect(await store.get("user-1", "p1")).toBeUndefined());
    expect(screen.queryByText(VIDEO_COPY.line.watching)).not.toBeInTheDocument();
    expect(calls.some((c) => c.startsWith("create:"))).toBe(false);
  });

  it("a Cancel while the connection is down does not jam: a new Use this video then goes through (A2)", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    try {
      render(<Harness />);
      await open();
      await choose(clip({ size: 25 }));
      await useIt();
      await screen.findByText(VIDEO_COPY.line.paused);
      await act(async () => void fireEvent.click(screen.getByRole("button", { name: VIDEO_COPY.line.cancel })));
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
      await open();
      await choose(clip({ size: 25 }));
      await useIt();
      await waitFor(() => expect(calls).toContain("uploaded"));
      expect(calls.some((c) => c.startsWith("put:"))).toBe(true);
    } finally {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    }
  });

  it("when the draft cannot be made offline the sheet stays open with the offline words, not a false 'paused' (A2)", async () => {
    ensure = async () => ({ kind: "offline" });
    render(<Harness />);
    await open();
    await choose(clip());
    await useIt();
    expect(await screen.findByText(VIDEO_COPY.sheet.offline)).toBeInTheDocument();
    expect(screen.queryByText(VIDEO_COPY.line.paused)).not.toBeInTheDocument();
  });

  it("a Cancel that lands while the file is being put on the phone starts no upload and leaves no file (A2)", async () => {
    let open_: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (open_ = resolve));
    const real = store.put;
    store = { ...store, put: async (v) => (await gate, real(v)) } as typeof store;
    render(<Harness />);
    await open();
    await choose(clip());
    await useIt();
    // While it is made smaller the sheet is still open: closing it is the Cancel.
    await act(async () => void fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" }));
    await act(async () => open_());
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls.some((c) => c.startsWith("create:"))).toBe(false);
    expect(await store.get("user-1", "p1")).toBeUndefined();
  });
});

describe("D3: a Cancel taken offline is remembered and sent (U4 review)", () => {
  const offlineError = async () => (await import("@/lib/api-client")).OFFLINE_MESSAGE;

  it("G-VID-5: Cancel with no connection drops the file at once, keeps the owed cancel and sends it when the connection returns", async () => {
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    vi.mocked(videoApiClient.putPart).mockImplementationOnce(() => new Promise<void>(() => undefined));
    render(<Harness />);
    await open();
    await choose(clip({ size: 2_500 }));
    await useIt();
    await screen.findByText(/Uploading your video/);
    vi.mocked(videoApiClient.cancel).mockRejectedValueOnce(new ApiError(await offlineError(), 0));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: VIDEO_COPY.line.cancel })));
    await waitFor(async () => expect(await store.owedCancels("user-1")).toEqual([expect.objectContaining({ productId: "p1", readId: "r1", orgId: "org-1", team: false })]));
    expect(await store.get("user-1", "p1")).toBeUndefined();
    expect(calls).not.toContain("cancel");
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(calls).toContain("cancel"));
    await waitFor(async () => expect(await store.owedCancels("user-1")).toEqual([]));
  });

  it("G-VID-6: an owed cancel is sent when the app next opens, and a read the server no longer has settles it", async () => {
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    await store.oweCancel({ userId: "user-1", productId: "p9", readId: "gone", orgId: "org-1", team: false });
    await store.oweCancel({ userId: "user-1", productId: "p8", readId: "later", orgId: "org-1", team: true });
    vi.mocked(videoApiClient.cancel).mockImplementation(async (_o, _p, readId) => {
      if (readId === "gone") throw new ApiError("no read", 404);
      throw new ApiError("later", 500);
    });
    render(<Harness />);
    await waitFor(async () => expect((await store.owedCancels("user-1")).map((c) => c.readId)).toEqual(["later"]));
    vi.mocked(videoApiClient.cancel).mockImplementation(async () => (calls.push("cancel"), { ...cancelReply, state: "CANCELLED" } as never));
  });

  it("G-VID-7: another person's owed cancel is dropped, never sent", async () => {
    await store.oweCancel({ userId: "user-1", productId: "p9", readId: "mine", orgId: "org-1", team: false });
    signedIn = "user-2";
    render(<Harness />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls).not.toContain("cancel");
    expect(await store.owedCancels("user-1")).toEqual([]);
  });

  it("G-VID-8: an owed cancel does not stop a new video on the same product", async () => {
    await store.oweCancel({ userId: "user-1", productId: "p1", readId: "old", orgId: "org-1", team: false });
    await store.put({ userId: "user-1", productId: "p1", blob: new Blob([new Uint8Array(5)]), mime: "video/mp4", durationMs: 1000, showToBuyers: false, askId: "a2" });
    expect((await store.get("user-1", "p1"))?.askId).toBe("a2");
    expect(await store.owedCancels("user-1")).toHaveLength(1);
  });
});

describe("small gaps the reviews left open (video-input)", () => {
  it("G-VID-1: a resumed upload the server refuses at the parts step shows the terminal line and lets go of the file (U4 review)", async () => {
    await store.put({ userId: "user-1", productId: "p1", blob: new Blob([new Uint8Array(25)]), mime: "video/mp4", durationMs: 42_000, showToBuyers: false, askId: "a1" });
    await store.patch("user-1", "p1", { readId: "r1" });
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    vi.mocked(videoApiClient.parts).mockRejectedValueOnce(Object.assign(new Error("gone"), { status: 409 }));
    render(<Harness />);
    expect(await screen.findByText(VIDEO_COPY.line.unusable)).toBeInTheDocument();
    expect(await store.get("user-1", "p1")).toBeUndefined();
  });

  it("G-VID-2: the upload is announced every 25 percent, not every percent (U4 review)", async () => {
    const { announcedPercent } = await import("@/components/listing/video/VideoLineView");
    expect([0, 24, 25, 49, 50, 99, 100].map(announcedPercent)).toEqual([0, 0, 25, 25, 50, 75, 100]);
  });

  it("G-VID-3: a failed upload is not 'being read', so only a read in hand says 'still being read'", async () => {
    const { UPLOAD } = await import("@/components/listing/video/useVideoUpload");
    const src = await import("node:fs").then((fs) => fs.readFileSync("src/components/listing/video/useVideoAdd.ts", "utf8"));
    expect(src).toMatch(/const IN_FLIGHT[^\n]*\[UPLOAD\.SHRINKING, UPLOAD\.UPLOADING, UPLOAD\.PAUSED\];/);
    expect(UPLOAD.FAILED).toBe("failed");
  });

  it("G-VID-4: Record with the camera blocked says so with the steps, and Pick from your phone is still there (D2 Refused)", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("coarse"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    Object.defineProperty(navigator, "permissions", { configurable: true, value: { query: async () => ({ state: "denied" }) } });
    try {
      render(<Harness />);
      await open();
      await act(async () => void fireEvent.click(screen.getByRole("button", { name: VIDEO_COPY.sheet.record })));
      expect(await screen.findByText(VIDEO_COPY.sheet.cameraBlocked)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: VIDEO_COPY.sheet.pickFromPhone })).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "permissions", { configurable: true, value: undefined });
      vi.unstubAllGlobals();
    }
  });

  it("G-VID-5: the paste-a-link field says Add video is for buyers to watch when the form offers a video to be read", async () => {
    const { YouTubeLinkField } = await import("@/components/product/youtube-link-field");
    const { MEDIA_COPY } = await import("@/components/product/media-copy");
    const { rerender } = render(<YouTubeLinkField open={false} onOpenChange={() => undefined} onAdd={() => true} inputRef={null} hint={MEDIA_COPY.manager.buyersHint} />);
    expect(screen.getByText(MEDIA_COPY.manager.buyersHint)).toBeInTheDocument();
    rerender(<YouTubeLinkField open={false} onOpenChange={() => undefined} onAdd={() => true} inputRef={null} />);
    expect(screen.queryByText(MEDIA_COPY.manager.buyersHint)).not.toBeInTheDocument();
  });
});
