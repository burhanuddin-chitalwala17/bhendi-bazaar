/**
 * What a video found, in the chat (video-input U5): D5 as a card among the messages, D6's use and its suggestion, the numbers heard
 * waiting for the numbers card. Routes are stubbed at `apiRequest`; a real read and a phone are not.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_AUTHOR, CHAT_LANGUAGE, CHAT_MESSAGE_KIND, CHAT_SENTENCE, type ChatDTO } from "@server/listing/chat/chat.types";
import { MINIMUM_ANSWER, QUESTION_SECTION, type ChatQuestion } from "@server/listing/listing-questions.types";
import { SALE_ITEM } from "@server/catalog/product-draft.types";
import type { VideoReadDTO, VideoUseDTO } from "@server/content/video/video.types";
import { VIDEO_COPY } from "@/components/listing/video/video-copy";
import { ASSIST_COPY } from "@/components/shared/forms/product/assist-copy";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, useParams: () => ({ orgId: "org-1" }), usePathname: () => "/org/org-1/products/p-1/chat" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => "user-1" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span data-testid="frame" aria-label={alt} /> }));
vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({ ...(await actual<object>()), useIsTabletUp: () => true }));
vi.mock("@/lib/offline/draft-store", async (original) => {
  const real = await original<typeof import("@/lib/offline/draft-store")>();
  const picks = real.memoryChatBackend();
  const sets = real.memoryChatBackend();
  return { ...real, browserPicksBackend: () => picks, browserSetsBackend: () => sets, browserBackend: () => real.memoryBackend() };
});

const api = vi.hoisted(() => ({ calls: [] as Array<{ url: string; method: string; body?: any }>, handlers: [] as Array<(url: string, method: string, body: any) => unknown | undefined> }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<object>()),
  apiRequest: async (url: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? "GET";
    api.calls.push({ url, method, body: init.body });
    for (const handler of api.handlers) {
      const out = handler(url, method, init.body);
      if (out === undefined) continue;
      if (out instanceof Error) throw out;
      return out;
    }
    throw new Error(`Unexpected request ${method} ${url}`);
  },
}));
vi.mock("@/lib/image/upload-batch", () => ({ uploadBatch: vi.fn() }));
vi.mock("@/lib/image/capture-checks", () => ({ analyseCapture: async () => null }));
if (!URL.createObjectURL) URL.createObjectURL = () => "blob:x";
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;
Element.prototype.scrollIntoView = vi.fn();

const { ChatScreen } = await import("@/components/listing/chat/ChatScreen");

const frames = [1, 2].map((n) => ({ n, atMs: n * 1000, caption: ["Front", "Back"][n - 1], url: `https://store/${n}` }));
const found = (over: Partial<VideoReadDTO> = {}): VideoReadDTO => ({
  id: "r1", productId: "p-1", state: "DONE", failure: null, attempt: 1, showToBuyers: false, seen: "CLEAR", text: "cotton hai", numbers: [], partial: false,
  contactHeard: false, frames, expiresAt: null, used: false, expired: false, gallery: null, ...over,
});
const used = (suggestion: Partial<VideoUseDTO["suggestion"]> = {}): VideoUseDTO => ({
  readId: "r1", onSale: false, version: 7, gallery: { version: 7, media: [{ kind: "IMAGE", ref: "https://cdn.example.com/f1.jpg", isThumbnail: true, slot: null }] },
  frames: [{ assetId: "a1", ref: "https://cdn.example.com/f1.jpg" }], framesLeftOut: 0, shown: null,
  suggestion: { mode: "applied", writingId: "w-1", offers: { name: "Blue Cotton Kurta" }, applied: ["name"], ...suggestion },
});

const price = { key: SALE_ITEM.PRICE, answer: MINIMUM_ANSWER, unit: null, options: [], askedBy: ["store"], step: "details", section: QUESTION_SECTION.MINIMUM } as unknown as ChatQuestion;
const chat = (over: Partial<ChatDTO> = {}): ChatDTO => ({
  chatId: "c-1", language: CHAT_LANGUAGE.EN, product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, missing: [], stock: [] } as never,
  messages: [{ id: "m1", createdAt: "2026-12-20T10:00:00.000Z", author: { kind: CHAT_AUTHOR.CHAT, name: null, mine: false }, kind: CHAT_MESSAGE_KIND.CHAT_SENTENCE, text: null, sentence: CHAT_SENTENCE.OPENED_EXISTING, facts: [], setKind: null }],
  hasMore: false, questions: [], noType: false, packOf: false, ready: false, reading: { available: true, refusal: null, until: null }, ...over,
});
let latest: VideoReadDTO | null;
let useAnswer: VideoUseDTO | Error;
const uses: Array<Record<string, unknown>> = [];
const suggests: Array<Record<string, unknown>> = [];

const renderChat = () =>
  render(<ChatScreen orgId="org-1" orgCode="ORG" categories={[{ id: "cat-1", name: "Kurtas", parentId: null }]} productId="p-1" team={false} initial={chat()} summary={{ name: "Rayon kurta", thumbnail: null, price: null, archived: false }} />);

beforeEach(() => {
  api.calls.length = 0;
  api.handlers.length = 0;
  uses.length = 0;
  suggests.length = 0;
  latest = found();
  useAnswer = used();
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  api.handlers.push((url, method, body) => {
    if (url.includes("/video-reads") && url.endsWith("?latest")) return latest;
    if (url.endsWith("/use")) return (uses.push(body), useAnswer);
    if (url.endsWith("/suggest")) return (suggests.push(body), { askId: "a", status: "written", writingId: "w-2", offers: { name: "Written Again" }, applied: ["name"], dropped: [], contactStripped: false, onSale: false, photosUsed: 2, askedOnProduct: 1, questions: [], questionsTotal: 0, usage: usageOf(), replayed: false });
    if (url.endsWith("/assist/usage")) return usageOf();
    if (method === "GET" && /\/chat$/.test(url)) return chat();
    return undefined;
  });
});
const usageOf = () => ({ today: 1, thisMonth: 1, dailyLimit: 50, monthlyLimit: 150, dayLeft: 49, monthLeft: 149, left: 49, limitedBy: "day", showCount: false, standing: null });

describe("D5 in the chat (A5, A6)", () => {
  it("shows what was found as a card among the messages, with the signed-off words", async () => {
    renderChat();
    const c = await screen.findByTestId("what-we-found");
    expect(within(c).getByText(VIDEO_COPY.found.title)).toBeInTheDocument();
    expect(within(c).getAllByRole("checkbox")).toHaveLength(2);
    expect(within(c).getByDisplayValue("cotton hai")).toBeInTheDocument();
  });

  it("Write it for me uses the read with the ticked frame, then the suggestion is the chat's own card, with no ask made (A6, Q13)", async () => {
    renderChat();
    const c = await screen.findByTestId("what-we-found");
    fireEvent.click(within(c).getByLabelText("Back"));
    await act(async () => void fireEvent.click(within(c).getByRole("button", { name: VIDEO_COPY.found.writeIt })));
    await waitFor(() => expect(uses).toHaveLength(1));
    expect(uses[0]).toEqual({ frames: [2], text: "cotton hai", notes: "" });
    await waitFor(() => expect(screen.queryByTestId("what-we-found")).toBeNull());
    expect(suggests).toHaveLength(0);
    // The words are checked in the preview now: the chat keeps no card of its own for them.
    expect(screen.queryByText(/Here's what we (wrote|could write)/)).not.toBeInTheDocument();
  });

  it("a changed read is written again naming the read, from the corrected words (Q13)", async () => {
    useAnswer = used({ mode: "write_again", writingId: null, offers: {}, applied: [] });
    renderChat();
    const c = await screen.findByTestId("what-we-found");
    fireEvent.change(within(c).getByDisplayValue("cotton hai"), { target: { value: "cotton hai, M L" } });
    await act(async () => void fireEvent.click(within(c).getByRole("button", { name: VIDEO_COPY.found.writeIt })));
    await waitFor(() => expect(suggests).toHaveLength(1));
    expect(suggests[0]).toMatchObject({ readId: "r1", notes: "cotton hai, M L" });
  });

  it("a removed photo offers Write it again and asks nothing (Q13)", async () => {
    useAnswer = used({ mode: "photos_changed", writingId: null, offers: {}, applied: [] });
    renderChat();
    const c = await screen.findByTestId("what-we-found");
    await act(async () => void fireEvent.click(within(c).getByRole("button", { name: VIDEO_COPY.found.writeIt })));
    expect(await screen.findByText(ASSIST_COPY.photosChanged)).toBeInTheDocument();
    expect(suggests).toHaveLength(0);
  });

  it("an empty read says why and offers Add photos and Type a note (A8)", async () => {
    latest = found({ failure: "TOO_DARK", seen: "DARK", text: null, frames: [] });
    renderChat();
    expect(await screen.findByText(VIDEO_COPY.found.couldntMake(VIDEO_COPY.found.both(VIDEO_COPY.found.dark, VIDEO_COPY.found.heardNothing)))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: VIDEO_COPY.found.typeNote })).toBeInTheDocument();
  });

  it("no read, no card", async () => {
    latest = null;
    renderChat();
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith("?latest"))).toBe(true));
    expect(screen.queryByTestId("what-we-found")).toBeNull();
  });
});

describe("D7 in the chat: a save of a later photo keeps what the server added", () => {
  it("the save holds the adopted gallery whole, the shown video included, then the new photo", async () => {
    const { chatMediaOf } = await import("@/components/listing/video/video-use");
    const adopted = [{ kind: "IMAGE" as const, ref: "f1", isThumbnail: true, slot: null }, { kind: "VIDEO" as const, ref: "v", isThumbnail: false, slot: null }];
    expect(chatMediaOf(adopted, ["f1", "new"]).map((m) => `${m.kind}:${m.ref}:${m.isThumbnail}`)).toEqual(["IMAGE:f1:true", "VIDEO:v:false", "IMAGE:new:false"]);
    expect(chatMediaOf([], ["a", "b"]).map((m) => m.isThumbnail)).toEqual([true, false]);
  });
});
