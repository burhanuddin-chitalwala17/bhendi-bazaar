/**
 * The chat frame (listing-chat U4: C1, C10, C11; D8's frame, D10). The routes are stubbed at `apiRequest`, so nothing
 * reaches a network. Each test name carries the acceptance id or state row it closes.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import { CHAT_AUTHOR, CHAT_LANGUAGE, CHAT_MESSAGE_KIND, CHAT_SENTENCE, CHAT_SWITCH, type ChatDTO, type ChatMessageDTO } from "@server/listing/chat/chat.types";
import { MINIMUM_ANSWER, QUESTION_SECTION, type ChatQuestion } from "@server/listing/listing-questions.types";
import { SALE_ITEM } from "@server/catalog/product-draft.types";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ orgId: "org-1" }),
  usePathname: () => "/org/org-1/products/p-1/chat",
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => "" }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
const api = vi.hoisted(() => ({ calls: [] as Array<{ url: string; method: string; body?: unknown }>, replies: [] as Array<unknown | ((url: string) => unknown)> }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<object>()),
  apiRequest: async (url: string, init: { method?: string; body?: unknown } = {}) => {
    // Opening a product asks once after its newest video read, so what a video found waits for the shop (video-input Q9); not the chat's own traffic.
    if (url.endsWith("/video-reads?latest")) return null;
    api.calls.push({ url, method: init.method ?? "GET", body: init.body });
    const next = api.replies.shift();
    const reply = typeof next === "function" ? (next as (u: string) => unknown)(url) : next;
    if (reply instanceof Error) throw reply;
    return reply;
  },
}));

const { ChatScreen } = await import("@/components/listing/chat/ChatScreen");
const { BackToChat } = await import("@/components/listing/chat/BackToChat");
const { PRODUCT_CONSOLE_COPY } = await import("@/components/product/console/console-copy");
const { CHAT_COPY, sentenceFor } = await import("@/components/listing/chat/chat-copy");
const { lineOf, factsLine } = await import("@/components/listing/chat/chat-lines");
const { mergeAfter, mergeBefore } = await import("@/components/listing/chat/chat-messages");
const { stepOfQuestion, askedStep } = await import("@/components/listing/chat/chat-steps");

const message = (over: Partial<ChatMessageDTO> & { id: string }): ChatMessageDTO => ({
  createdAt: "2026-12-20T10:00:00.000Z",
  author: { kind: CHAT_AUTHOR.CHAT, name: null, mine: false },
  kind: CHAT_MESSAGE_KIND.CHAT_SENTENCE,
  text: null, sentence: null, facts: [], setKind: null, ...over,
});
const question = (key: string, label: string): ChatQuestion => ({ key, label, answer: "choice", unit: null, options: [], askedBy: ["store"], step: "details", section: QUESTION_SECTION.TYPE }) as never;
const chatOf = (over: Partial<ChatDTO> = {}): ChatDTO => ({
  chatId: "c-1", language: CHAT_LANGUAGE.EN,
  product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, missing: [] },
  messages: [message({ id: "m1", sentence: CHAT_SENTENCE.OPENED_EXISTING })],
  hasMore: false, questions: [question("fabric", "Fabric")], noType: false, packOf: false, ready: false,
  reading: { available: true, refusal: null, until: null }, ...over,
});
const summary = { name: "Rayon kurta", thumbnail: null, price: 49900, archived: false };

beforeEach(() => {
  api.calls.length = 0;
  api.replies.length = 0;
  router.push.mockReset();
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
});

describe("the frame's first message and header (C1 First use)", () => {
  it("a new product shows 'New product', Switch to form, the draft line and the first message with no request made (spec R1)", () => {
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId={null} team={false} initial={null} summary={null} />);
    expect(screen.getByRole("heading", { name: "New product" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Switch to form" })).toBeInTheDocument();
    expect(screen.getByText("Draft · saved as you go")).toBeInTheDocument();
    expect(screen.getByText(/Let's list your product\. Add two or more photos/)).toBeInTheDocument();
    expect(screen.getByText(/You only add the price, how many and the weight/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add photos" })).toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });

  it("Switch to form on a new product opens the new-product form, keeping where Home sent it from (A9, C10)", () => {
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId={null} team={false} initial={null} summary={null} returnFrom="home" />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to form" }));
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products/new?view=form&from=home");
    expect(api.calls).toEqual([]);
  });

  it("a product on sale says 'On sale · changes save at once' and each saved set 'Saved — buyers see it now.' (C1 Success)", () => {
    const sets = chatOf({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: true, missing: [] }, messages: [message({ id: "m2", kind: CHAT_MESSAGE_KIND.SAVED_SET, facts: ["fabric"] })] });
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={sets} summary={summary} />);
    expect(screen.getByText("On sale · changes save at once")).toBeInTheDocument();
    expect(screen.getByText("Saved — buyers see it now.")).toBeInTheDocument();
  });

  it("a saved set on a draft names what changed in the shop's words, never a value (D1, journey 1)", () => {
    const saved = chatOf({ messages: [message({ id: "m2", kind: CHAT_MESSAGE_KIND.SAVED_SET, facts: ["sleeveLength", "fit", "careInstructions"] })], questions: [question("sleeveLength", "Sleeve length"), question("fit", "Fit"), question("careInstructions", "Wash care")] });
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={saved} summary={summary} />);
    expect(screen.getByText("Saved: sleeve length, fit, wash care.")).toBeInTheDocument();
  });
});

describe("a product made in the form opens on its open questions (A10, C1 Empty)", () => {
  it("opens with the existing product's line and no request beyond the page's own read", () => {
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf()} summary={summary} />);
    expect(screen.getByText("Here's what buyers still want to know about this product")).toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });

  it("with nothing open it says what to do instead (C1 Empty)", () => {
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf({ questions: [] })} summary={summary} />);
    expect(screen.getByText(CHAT_COPY.openedNone)).toBeInTheDocument();
    expect(screen.queryByText("Here's what buyers still want to know about this product")).not.toBeInTheDocument();
  });

  it("a product with no type yet is not 'nothing open': its type is still to ask", () => {
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf({ questions: [], noType: true })} summary={summary} />);
    expect(screen.queryByText(CHAT_COPY.openedNone)).not.toBeInTheDocument();
  });
});

describe("Switch to form and Back to chat (A9, C10, R17)", () => {
  it("Switch to form opens the form at the step holding the open question and counts the move with that question", async () => {
    api.replies.push({ ok: true });
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf()} summary={summary} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to form" }));
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products/p-1/edit?step=details");
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(api.calls[0]).toMatchObject({ url: "/api/org/org-1/products/p-1/chat/switch", method: "POST", body: { to: CHAT_SWITCH.TO_FORM, question: "fabric" } });
  });

  it("a failed count never stops the move", async () => {
    api.replies.push(new ApiError("down", 503));
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf()} summary={summary} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to form" }));
    expect(router.push).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(api.calls).toHaveLength(1));
  });

  it("the open sale-minimum item opens the step it lives on (price -> 'price')", () => {
    const minimum = { key: SALE_ITEM.PRICE, answer: MINIMUM_ANSWER, unit: null, options: [], askedBy: ["store"], step: "details", section: QUESTION_SECTION.MINIMUM } as never;
    expect(stepOfQuestion(minimum)).toBe("price");
    expect(stepOfQuestion(question("fabric", "Fabric"))).toBe("details");
    expect(stepOfQuestion(undefined)).toBeNull();
  });

  it("nothing open: the form opens at its own last step, with no step asked", () => {
    api.replies.push({ ok: true });
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf({ questions: [] })} summary={summary} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to form" }));
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products/p-1/edit");
  });

  it("the team's switch goes to the team's form and is not counted (no measure for the team)", () => {
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team initial={chatOf()} summary={summary} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to form" }));
    expect(router.push).toHaveBeenCalledWith("/admin/products/p-1/edit?step=details");
    expect(api.calls).toEqual([]);
  });

  it("only a real step is ever opened from the address", () => {
    expect(askedStep("price")).toBe("price");
    expect(askedStep("../../etc")).toBeNull();
    expect(askedStep(["price"])).toBeNull();
    expect(askedStep(undefined)).toBeNull();
  });

  it("Back to chat goes to the product's chat and counts the move; before a draft exists, to the new-product chat", async () => {
    api.replies.push({ ok: true });
    const { unmount } = render(<BackToChat orgId="org-1" productId="p-1" team={false} />);
    const link = screen.getByRole("link", { name: "Back to chat" });
    expect(link).toHaveAttribute("href", "/org/org-1/products/p-1/chat");
    fireEvent.click(link);
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(api.calls[0].body).toEqual({ to: CHAT_SWITCH.TO_CHAT, question: null });
    unmount();
    render(<BackToChat orgId="org-1" productId={null} team={false} />);
    expect(screen.getByRole("link", { name: "Back to chat" })).toHaveAttribute("href", "/org/org-1/products/new");
  });

  it("the team's Back to chat opens the team's chat page", () => {
    render(<BackToChat orgId="org-1" productId="p-1" team />);
    expect(screen.getByRole("link", { name: "Back to chat" })).toHaveAttribute("href", "/admin/products/p-1/chat");
  });
});

describe("copying from a product still opens the form (review)", () => {
  it("the picker sends a copy to ?copyFrom= and Start blank to ?view=form, never a malformed query", async () => {
    const { CopyFromPicker } = await import("@/components/product/console/productAdd/CopyFromPicker");
    render(<CopyFromPicker options={[{ id: "src-1", name: "Rayon kurta", sku: null } as never]} selectedId="src-1" newProductPath="/org/org-1/products/new" />);
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    fireEvent.click(await screen.findByText(PRODUCT_CONSOLE_COPY.add.startBlank));
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products/new?view=form");
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    fireEvent.click(await screen.findByText("Rayon kurta"));
    expect(router.push).toHaveBeenLastCalledWith("/org/org-1/products/new?copyFrom=src-1");
  });

  it("Back to chat before a draft exists keeps where Home sent the shop from", () => {
    render(<BackToChat orgId="org-1" productId={null} team={false} returnFrom="home" />);
    expect(screen.getByRole("link", { name: "Back to chat" })).toHaveAttribute("href", "/org/org-1/products/new?from=home");
  });
});

describe("C1 states", () => {
  it("opening shows three skeleton rows, then the messages (Loading)", async () => {
    api.replies.push(chatOf());
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={null} summary={summary} />);
    expect(screen.getByRole("status", { busy: true })).toBeInTheDocument();
    expect(await screen.findByText("Here's what buyers still want to know about this product")).toBeInTheDocument();
    expect(api.calls[0].url).toBe("/api/org/org-1/products/p-1/chat");
  });

  it("a chat that fails to open says so and offers Try again and Switch to form (Retryable error)", async () => {
    api.replies.push(new ApiError("down", 503), chatOf());
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={null} summary={summary} />);
    expect(await screen.findByText(CHAT_COPY.openFailed)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Switch to form" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Here's what buyers still want to know about this product")).toBeInTheDocument();
  });

  it("a removed product says 'This draft was removed on another device.' with Back to drafts (Terminal error)", async () => {
    api.replies.push(new ApiError("gone", 404));
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={null} summary={summary} />);
    expect(await screen.findByText("This draft was removed on another device.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to drafts" })).toHaveAttribute("href", "/org/org-1/products?shelf=drafts");
  });

  it("an archived product says so with Restore, and the history stays readable (Refused)", () => {
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf()} summary={{ ...summary, archived: true }} />);
    expect(screen.getByText("This product is archived. Restore it to change it.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(screen.getByText("Here's what buyers still want to know about this product")).toBeInTheDocument();
  });

  it("an off-topic reply carries Help (Refused, R12)", () => {
    const off = chatOf({ messages: [message({ id: "m2", sentence: CHAT_SENTENCE.OFF_TOPIC })] });
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={off} summary={summary} />);
    expect(screen.getByText("I can help with this product's listing — for anything else, use Help.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Help" })).toBeInTheDocument();
  });

  it("the team's lines carry 'Bhendi-Bazaar.Com team' and another member's their name (R14)", () => {
    const lines = chatOf({
      messages: [
        message({ id: "m2", author: { kind: CHAT_AUTHOR.TEAM, name: null, mine: false }, kind: CHAT_MESSAGE_KIND.SAVED_SET, facts: ["fabric"] }),
        message({ id: "m3", author: { kind: CHAT_AUTHOR.SHOP, name: "Aamir", mine: false }, kind: CHAT_MESSAGE_KIND.SHOP_TEXT, text: "suti hai" }),
        message({ id: "m4", author: { kind: CHAT_AUTHOR.SHOP, name: null, mine: true }, kind: CHAT_MESSAGE_KIND.SHOP_TEXT, text: "my own words" }),
      ],
    });
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={lines} summary={summary} />);
    expect(screen.getByText("Bhendi-Bazaar.Com team")).toBeInTheDocument();
    expect(screen.getByText("Aamir")).toBeInTheDocument();
    expect(screen.getAllByText(/^(Aamir|Bhendi-Bazaar.Com team)$/)).toHaveLength(2);
    expect(screen.getByText("my own words")).toBeInTheDocument();
  });

  it("a long message from the shop wraps fully (Long content)", () => {
    const long = "x".repeat(300) + " end";
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf({ messages: [message({ id: "m2", author: { kind: CHAT_AUTHOR.SHOP, name: null, mine: true }, kind: CHAT_MESSAGE_KIND.SHOP_TEXT, text: long })] })} summary={summary} />);
    expect(screen.getByText(long).className).toContain("break-words");
  });
});

describe("messages and paging (R15, C1 Many items, Partial, Stale)", () => {
  const earlierPage = (ids: string[], hasMore: boolean) => ({ messages: ids.map((id) => message({ id, kind: CHAT_MESSAGE_KIND.SHOP_TEXT, text: `line ${id}`, author: { kind: CHAT_AUTHOR.SHOP, name: null, mine: true } })), hasMore });
  const watcher = () => {
    const state: { trigger: () => void } = { trigger: () => undefined };
    vi.stubGlobal("IntersectionObserver", class {
      constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) { state.trigger = () => cb([{ isIntersecting: true }]); }
      observe() {} unobserve() {} disconnect() {}
    });
    return state;
  };

  it("scrolling to the top asks for the messages before the oldest held and puts them above (R15)", async () => {
    const seen = watcher();
    api.replies.push(earlierPage(["e1", "e2"], false));
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf({ hasMore: true })} summary={summary} />);
    act(() => seen.trigger());
    expect(await screen.findByText("line e1")).toBeInTheDocument();
    expect(api.calls[0].url).toBe("/api/org/org-1/products/p-1/chat?before=m1");
    const lines = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(lines.indexOf("line e1")).toBeLessThan(lines.findIndex((t) => t?.startsWith("Here's what")));
  });

  it("while earlier messages load it says 'Loading earlier messages…'", async () => {
    const seen = watcher();
    let release: (v: unknown) => void = () => undefined;
    api.replies.push(() => new Promise((resolve) => (release = resolve)) as never);
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf({ hasMore: true })} summary={summary} />);
    act(() => seen.trigger());
    expect(await screen.findByText("Loading earlier messages…")).toBeInTheDocument();
    await act(async () => release(earlierPage(["e1"], false)));
  });

  it("a failed earlier page says so beside Try again and the rest keeps working (Partial)", async () => {
    const seen = watcher();
    api.replies.push(new ApiError("down", 503), earlierPage(["e1"], false));
    render(<ChatScreen categories={[]} orgCode="ORG" orgId="org-1" productId="p-1" team={false} initial={chatOf({ hasMore: true })} summary={summary} />);
    act(() => seen.trigger());
    expect(await screen.findByText(/Couldn't load earlier messages/)).toBeInTheDocument();
    expect(screen.getByText("Here's what buyers still want to know about this product")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("line e1")).toBeInTheDocument();
  });

  it("a page that overlaps what is held shows nothing twice", () => {
    const a = [message({ id: "1" }), message({ id: "2" })];
    expect(mergeBefore(a, [message({ id: "0" }), message({ id: "1" })]).map((m) => m.id)).toEqual(["0", "1", "2"]);
    expect(mergeAfter(a, [message({ id: "2" }), message({ id: "3" })]).map((m) => m.id)).toEqual(["1", "2", "3"]);
  });

  it("returning after ten minutes loads what is new at the bottom under 'New since you were here' (Stale)", async () => {
    let clock = 1_000_000;
    const { useChat } = await import("@/components/listing/chat/useChat");
    const { chatSource } = await import("@/components/listing/chat/chatSource");
    const { renderHook } = await import("@testing-library/react");
    api.replies.push(
      { messages: [message({ id: "m2", kind: CHAT_MESSAGE_KIND.SHOP_TEXT, text: "from Aamir" })], hasMore: false },
      chatOf({ messages: [message({ id: "m9" })] }),
    );
    const source = chatSource("org-1", "p-1", false);
    const { result } = renderHook(() => useChat(source, chatOf(), { pollMs: 10_000_000, now: () => clock }));
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    clock += 11 * 60_000;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(result.current.newSinceId).toBe("m2"));
    expect(api.calls[0].url).toBe("/api/org/org-1/products/p-1/chat?after=m1");
    expect(result.current.chat?.messages.map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  it("an away return while a poll is already in flight still marks what is new", async () => {
    let clock = 1_000_000;
    const { useChat } = await import("@/components/listing/chat/useChat");
    const { chatSource } = await import("@/components/listing/chat/chatSource");
    const { renderHook } = await import("@testing-library/react");
    let release: (v: unknown) => void = () => undefined;
    api.replies.push(() => new Promise((resolve) => (release = resolve)) as never, chatOf());
    const { result } = renderHook(() => useChat(chatSource("org-1", "p-1", false), chatOf(), { pollMs: 50, now: () => clock }));
    await waitFor(() => expect(api.calls).toHaveLength(1));
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    clock += 11 * 60_000;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await act(async () => release({ messages: [message({ id: "m2" })], hasMore: false }));
    await waitFor(() => expect(result.current.newSinceId).toBe("m2"));
  });

  it("a short absence loads what is new without the marker", async () => {
    let clock = 1_000_000;
    const { useChat } = await import("@/components/listing/chat/useChat");
    const { chatSource } = await import("@/components/listing/chat/chatSource");
    const { renderHook } = await import("@testing-library/react");
    api.replies.push({ messages: [message({ id: "m2" })], hasMore: false }, chatOf());
    const { result } = renderHook(() => useChat(chatSource("org-1", "p-1", false), chatOf(), { pollMs: 10_000_000, now: () => clock }));
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    clock += 60_000;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(result.current.chat?.messages).toHaveLength(2));
    expect(result.current.newSinceId).toBeNull();
  });
});

describe("the chat's sentences and lines (D8 frame)", () => {
  it("a sentence is written in the chat's language", () => {
    expect(sentenceFor(CHAT_SENTENCE.READY, CHAT_LANGUAGE.EN)).toBe("That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready.");
    expect(sentenceFor(CHAT_SENTENCE.READY, CHAT_LANGUAGE.HI)).toContain("आपका प्रोडक्ट तैयार है");
    expect(sentenceFor(CHAT_SENTENCE.OFF_TOPIC, CHAT_LANGUAGE.EN)).toContain("use Help");
  });

  it("an undone set and a suggestion read in the deck's words", () => {
    const ctx = { language: CHAT_LANGUAGE.EN, onSale: false, questions: [question("fabric", "Fabric")] };
    expect(lineOf(message({ id: "u", kind: CHAT_MESSAGE_KIND.UNDONE_SET, facts: ["fabric"] }), ctx)).toBe("Undone — fabric back as they were.");
    expect(lineOf(message({ id: "s", kind: CHAT_MESSAGE_KIND.SUGGESTION, facts: ["name", "description", "keyFeatures", "categoryId"] }), ctx)).toBe("4 fields written for you · not checked yet");
    expect(factsLine(["price", "stock", "weight"], [])).toBe("price, stock, packed weight");
  });
});
