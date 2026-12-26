/**
 * What a video found, on the form's Photos and video step (video-input U5): D5 where the link was, D6's use and its suggestion, D7's
 * adoption of the version the server moved. The routes and the model are stubbed; the server's own rules are pinned in
 * tests/integration/video-use.test.ts. A real read, frames and a phone need a phone.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import type { ProductDetails } from "@/components/product/console/types";
import type { AssistUsageDTO, SuggestionResultDTO } from "@server/listing/assist.types";
import type { VideoReadDTO, VideoUseDTO } from "@server/content/video/video.types";
import { draftApi } from "../helpers/draft-api";
import { VIDEO_COPY } from "@/components/listing/video/video-copy";
import { ASSIST_COPY } from "@/components/shared/forms/product/assist-copy";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, useParams: () => ({ orgId: "org-1" }), usePathname: () => "/org/org-1/products/d-1/edit" }));
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => "user-1" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span data-testid="frame" aria-label={alt} /> }));
vi.mock("@/components/product/product-media-manager", () => ({ ProductMediaManager: () => <div data-testid="media-manager" /> }));

const frames = [1, 2, 3, 4].map((n) => ({ n, atMs: n * 1000, caption: ["Front", "Close-up of the print", "Back", "Sleeve"][n - 1], url: `https://store/${n}` }));
const found = (over: Partial<VideoReadDTO> = {}): VideoReadDTO => ({
  id: "r1", productId: "d-1", state: "DONE", failure: null, attempt: 1, showToBuyers: false, seen: "CLEAR", text: "cotton hai, M L XL", numbers: [], partial: false,
  contactHeard: false, frames, expiresAt: null, used: false, expired: false, gallery: null, ...over,
});
let latestReply: VideoReadDTO | null = found();
let useReply: VideoUseDTO | Error;
const useCalls: Array<Record<string, unknown>> = [];
vi.mock("@/components/listing/video/videoApiClient", () => ({
  videoApiClient: {
    latest: vi.fn(async () => latestReply),
    use: vi.fn(async (_o: string, _p: string, _r: string, body: Record<string, unknown>) => {
      useCalls.push(body);
      if (useReply instanceof Error) throw useReply;
      return useReply;
    }),
    create: vi.fn(), parts: vi.fn(), putPart: vi.fn(), uploaded: vi.fn(), read: vi.fn(), cancel: vi.fn(), retry: vi.fn(),
  },
}));

const api = draftApi();
const suggests: Array<Record<string, unknown>> = [];
const usage: AssistUsageDTO = { today: 1, thisMonth: 1, dailyLimit: 50, monthlyLimit: 150, dayLeft: 49, monthLeft: 149, left: 49, limitedBy: "day", showCount: false, standing: null };
let suggestStatus: SuggestionResultDTO["status"] = "written";
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<object>()),
  apiRequest: async (url: string, init: { method?: string; body?: unknown } = {}) => {
    if (url.endsWith("/suggest")) {
      suggests.push((init.body ?? {}) as Record<string, unknown>);
      return { askId: "a", status: suggestStatus, writingId: "w-2", offers: { name: "Written Again" }, applied: ["name"], dropped: [], contactStripped: false, onSale: false, photosUsed: 3, askedOnProduct: 1, questions: [], questionsTotal: 0, usage, replayed: false };
    }
    if (url.endsWith("/assist/usage")) return usage;
    if (url.endsWith("/questions")) return { questions: [], noType: false };
    return api.handler(url, init as never);
  },
}));
vi.mock("@/lib/image/upload-batch", () => ({ uploadBatch: vi.fn() }));
if (!URL.createObjectURL) URL.createObjectURL = () => "blob:x";
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;

const { ProductForm } = await import("@/components/shared/forms/product");
const { AUTOSAVE_QUIET_MS } = await import("@/components/shared/forms/product/useDraftAutosave");

const org = { id: "org-1", name: "Noor Attar House", code: "NOOR", handle: "noor" };
const location = { id: "loc-1", name: "Shop", city: "Mumbai", pincode: "400003", isActive: true };
const draft = (over: Partial<ProductDetails> = {}): ProductDetails => ({
  id: "d-1", slug: "", name: "", description: "", price: 0, currency: "INR", category: { id: "", name: "" }, tags: [], flags: [], stock: 0,
  lowStockThreshold: 10, weight: 0, media: [{ id: "m1", kind: "IMAGE", ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null } as never],
  thumbnail: "https://cdn.example.com/1.jpg", org, stockLocations: [], createdAt: new Date(), version: 3, lastEditedAt: new Date(), lastEditedBy: "Aamir", teamEditedAt: null,
  isDraft: true, draftStep: "photos", ...over,
});
const renderForm = (product = draft()) =>
  render(<ProductForm product={product} categories={[{ id: "cat-1", name: "Kurta" }]} orgs={[org]} locations={[location]} onSubmit={vi.fn() as never} onCancel={vi.fn()} uploadEndpoints={{ token: "/t", confirm: "/c" }} />);

const used = (over: Partial<VideoUseDTO> = {}, suggestion: Partial<VideoUseDTO["suggestion"]> = {}): VideoUseDTO => ({
  readId: "r1", onSale: false, version: 9,
  gallery: { version: 9, media: [{ kind: "IMAGE", ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null }, { kind: "IMAGE", ref: "https://cdn.example.com/f2.jpg", isThumbnail: false, slot: null }] },
  frames: [{ assetId: "a2", ref: "https://cdn.example.com/f2.jpg" }], framesLeftOut: 0, shown: null,
  suggestion: { mode: "applied", writingId: "w-1", offers: { name: "Blue Cotton Kurta" }, applied: ["name"], ...suggestion }, ...over,
});

const card = () => screen.findByTestId("what-we-found");
const writeIt = async () => {
  const c = await card();
  await act(async () => void fireEvent.click(within(c).getByRole("button", { name: VIDEO_COPY.found.writeIt })));
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  api.reset();
  suggests.length = 0;
  useCalls.length = 0;
  latestReply = found();
  useReply = used();
  suggestStatus = "written";
  localStorage.clear();
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
});
afterEach(() => vi.useRealTimers());

describe("D5 in the form (A5, A6)", () => {
  it("shows what was found on the Photos and video step, and the line says only that it is read (A5)", async () => {
    renderForm();
    const c = await card();
    expect(within(c).getByText(VIDEO_COPY.found.title)).toBeInTheDocument();
    expect(within(c).getAllByRole("checkbox")).toHaveLength(4);
    expect(screen.getByText(VIDEO_COPY.line.ready)).toBeInTheDocument();
  });

  it("nothing is shown for a read already used or none at all", async () => {
    latestReply = null;
    renderForm();
    await waitFor(() => expect(screen.getByTestId("video-link")).toBeInTheDocument());
    expect(screen.queryByTestId("what-we-found")).toBeNull();
  });

  it("ticking two frames and Write it for me uses the read with those two, the words and the notes typed (A6)", async () => {
    renderForm();
    const c = await card();
    fireEvent.click(within(c).getByLabelText("Front"));
    fireEvent.click(within(c).getByLabelText("Back"));
    await writeIt();
    await waitFor(() => expect(useCalls).toHaveLength(1));
    expect(useCalls[0]).toEqual({ frames: [1, 3], text: "cotton hai, M L XL", notes: "" });
  });
});

describe("D6 and D7: what a use does on the form (A4, A6, H8)", () => {
  it("an unchanged read's suggestion is shown with no call to suggest, and the card is gone (Q13)", async () => {
    renderForm();
    await writeIt();
    await waitFor(() => expect(screen.queryByTestId("what-we-found")).toBeNull());
    expect(suggests).toHaveLength(0);
    expect(screen.getAllByText(ASSIST_COPY.written).length).toBeGreaterThan(0);
  });

  it("adopts the version the use moved, so the next autosave claims it and does not drop the frames (H8)", async () => {
    renderForm();
    await writeIt();
    await waitFor(() => expect(useCalls).toHaveLength(1));
    fireEvent.click(screen.getAllByRole("tab", { name: /^What it is/ })[0] ?? screen.getAllByRole("button", { name: /^What it is/ })[0]);
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft cotton." } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    const saves = api.calls.filter((c) => c.kind === "save");
    // The first save after the use claims the version the use moved to, never the 3 the page opened with.
    expect(saves[0]?.body.seenVersion).toBe(9);
    // The frames are in the gallery the form holds, so no save drops them.
    for (const save of saves) expect(save.body.media === undefined || (save.body.media as Array<{ ref: string }>).some((m) => m.ref === "https://cdn.example.com/f2.jpg")).toBe(true);
  });

  it("words corrected means writing again, naming the read, from the corrected words (Q13)", async () => {
    useReply = used({}, { mode: "write_again", writingId: null, offers: {}, applied: [] });
    renderForm();
    const c = await card();
    fireEvent.change(within(c).getByDisplayValue("cotton hai, M L XL"), { target: { value: "cotton hai, S M" } });
    await writeIt();
    await waitFor(() => expect(suggests).toHaveLength(1));
    expect(suggests[0]).toMatchObject({ readId: "r1", notes: "cotton hai, S M" });
  });

  it("a photo the read saw has been removed: the suggestion is not used and Write it again is offered, nothing asked (Q13)", async () => {
    useReply = used({}, { mode: "photos_changed", writingId: null, offers: {}, applied: [] });
    renderForm();
    await writeIt();
    expect(await screen.findByText(ASSIST_COPY.photosChanged)).toBeInTheDocument();
    expect(suggests).toHaveLength(0);
  });

  it("a photos_changed answer to the ask itself charges nothing and shows the same offer (Q13)", async () => {
    useReply = used({}, { mode: "write_again", writingId: null, offers: {}, applied: [] });
    suggestStatus = "photos_changed";
    renderForm();
    await writeIt();
    expect(await screen.findByText(ASSIST_COPY.photosChanged)).toBeInTheDocument();
    expect(suggests[0]).toMatchObject({ readId: "r1" });
  });

  it("used on another device: the card says so and nothing is added (D5 Refused)", async () => {
    useReply = new ApiError("What we found was already used on another device.", 409, [{ path: "reason", message: "ALREADY_USED" }]);
    renderForm();
    await writeIt();
    expect(await screen.findByText(VIDEO_COPY.found.alreadyUsed)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: VIDEO_COPY.found.writeIt })).toBeNull();
  });

  it("numbers heard go to the rows under the notes box, and nothing is filled until Yes (A5, Q18)", async () => {
    latestReply = found({ numbers: [{ kind: "price", amount: "150", unit: null, perSet: null }] });
    renderForm();
    await writeIt();
    const rows = await screen.findByTestId("heard-numbers");
    expect(rows).toHaveTextContent("₹150");
    fireEvent.click(screen.getAllByRole("tab", { name: /^Price/ })[0] ?? screen.getAllByRole("button", { name: /^Price/ })[0]);
    expect((screen.getByLabelText(/^MRP/) as HTMLInputElement).value).not.toBe("150");
  });
});

describe("D7: the job's own append (H8)", () => {
  it("a stale poll never takes the version back: the next save claims the newest seen", async () => {
    const mediaOf = [{ kind: "IMAGE" as const, ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null }];
    const replies = [found({ showToBuyers: true, gallery: { version: 8, media: mediaOf } }), found({ showToBuyers: true, gallery: { version: 5, media: mediaOf } })];
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    vi.mocked(videoApiClient.latest).mockImplementation(async () => (replies.length > 1 ? replies.shift()! : replies[0]));
    renderForm();
    await card();
    await act(async () => void vi.advanceTimersByTime(6_000));
    await waitFor(() => expect(vi.mocked(videoApiClient.latest).mock.calls.length).toBeGreaterThan(1));
    fireEvent.click(screen.getAllByRole("tab", { name: /^What it is/ })[0] ?? screen.getAllByRole("button", { name: /^What it is/ })[0]);
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft cotton." } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(api.calls.filter((c) => c.kind === "save")[0]?.body.seenVersion).toBe(8);
    vi.mocked(videoApiClient.latest).mockImplementation(async () => latestReply);
  });

  it("keeps looking after the read is done until the shown video is in the gallery, then adopts that version", async () => {
    const mediaOf = (video: boolean) => [{ kind: "IMAGE" as const, ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null }, ...(video ? [{ kind: "VIDEO" as const, ref: "https://cdn.example.com/v.mp4", isThumbnail: false, slot: null }] : [])];
    const replies = [found({ showToBuyers: true, gallery: { version: 3, media: mediaOf(false) } }), found({ showToBuyers: true, gallery: { version: 8, media: mediaOf(true) } })];
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    vi.mocked(videoApiClient.latest).mockImplementation(async () => replies.length > 1 ? replies.shift()! : replies[0]);
    renderForm();
    await card();
    await act(async () => void vi.advanceTimersByTime(6_000));
    await waitFor(() => expect(vi.mocked(videoApiClient.latest).mock.calls.length).toBeGreaterThan(1));
    fireEvent.click(screen.getAllByRole("tab", { name: /^What it is/ })[0] ?? screen.getAllByRole("button", { name: /^What it is/ })[0]);
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft cotton." } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    const save = api.calls.filter((c) => c.kind === "save")[0];
    expect(save?.body.seenVersion).toBe(8);
    expect(save?.body.media === undefined || (save.body.media as Array<{ kind: string }>).some((m) => m.kind === "VIDEO")).toBe(true);
    vi.mocked(videoApiClient.latest).mockImplementation(async () => latestReply);
  });

  it("a shown video appended by the job moves the version the poll returns, and the form adopts both", async () => {
    latestReply = found({ showToBuyers: true, gallery: { version: 8, media: [{ kind: "IMAGE", ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null }, { kind: "VIDEO", ref: "https://cdn.example.com/v.mp4", isThumbnail: false, slot: null }] } });
    renderForm();
    await card();
    fireEvent.click(screen.getAllByRole("tab", { name: /^What it is/ })[0] ?? screen.getAllByRole("button", { name: /^What it is/ })[0]);
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft cotton." } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(api.calls.filter((c) => c.kind === "save")[0]?.body.seenVersion).toBe(8);
  });
});

describe("gap fixes D: ALREADY_USED re-reads the draft at once (U5)", () => {
  it("G-VID-9: after ALREADY_USED the other device's frames and version are adopted, so the next save claims that version", async () => {
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    useReply = new ApiError("What we found was already used on another device.", 409, [{ path: "reason", message: "ALREADY_USED" }]);
    const theirs = { version: 11, media: [{ kind: "IMAGE" as const, ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null }, { kind: "IMAGE" as const, ref: "https://cdn.example.com/other-frame.jpg", isThumbnail: false, slot: null }] };
    vi.mocked(videoApiClient.read).mockResolvedValue(found({ used: true, gallery: theirs }));
    renderForm();
    await writeIt();
    expect(await screen.findByText(VIDEO_COPY.found.alreadyUsed)).toBeInTheDocument();
    expect(videoApiClient.read).toHaveBeenCalledWith("org-1", expect.any(String), "r1", false);
    fireEvent.click(screen.getAllByRole("tab", { name: /^What it is/ })[0] ?? screen.getAllByRole("button", { name: /^What it is/ })[0]);
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft cotton." } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    const save = api.calls.filter((c) => c.kind === "save")[0];
    expect(save?.body.seenVersion).toBe(11);
  });

  it("G-VID-10: a re-read that fails changes nothing: the card still says it was used elsewhere", async () => {
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    useReply = new ApiError("used", 409, [{ path: "reason", message: "ALREADY_USED" }]);
    vi.mocked(videoApiClient.read).mockRejectedValue(new Error("offline"));
    renderForm();
    await writeIt();
    expect(await screen.findByText(VIDEO_COPY.found.alreadyUsed)).toBeInTheDocument();
  });
});

describe("U5 review: notes typed while the form saves first are the shop's too", () => {
  it("what is typed in the notes box after Write it for me is tapped, before the save lands, is what the use sends", async () => {
    renderForm();
    const notes = () => screen.getByPlaceholderText(ASSIST_COPY.notesPlaceholder) as HTMLTextAreaElement;
    // Something unsaved is on the form (the photos step still shows the video card), so the tap saves first.
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft cotton." } });
    api.next("save", () => {
      fireEvent.change(notes(), { target: { value: "typed while saving" } });
      return { id: "d-1", version: 4, lastEditedAt: new Date(), draftStep: null, putOnSaleAt: null };
    });
    await writeIt();
    await waitFor(() => expect(useCalls).toHaveLength(1));
        expect(useCalls[0]).toMatchObject({ notes: "typed while saving" });
  });
});
