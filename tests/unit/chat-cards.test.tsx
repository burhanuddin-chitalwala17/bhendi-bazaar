/**
 * The chat's cards (listing-chat U5: C2-C4, C9). Routes are stubbed at `apiRequest`, the device's database is in memory, and
 * uploads and the clock are stood in for, so nothing reaches a network. Each test name carries the acceptance id it closes.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import { CHAT_AUTHOR, CHAT_LANGUAGE, CHAT_MESSAGE_KIND, CHAT_SENTENCE, type ChatDTO, type ChatMessageDTO } from "@server/listing/chat/chat.types";
import { MINIMUM_ANSWER, QUESTION_SECTION, type ChatQuestion } from "@server/listing/listing-questions.types";
import { SALE_ITEM } from "@server/catalog/product-draft.types";
import { VERSION_FIELD } from "@server/catalog/product-edit";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, useParams: () => ({ orgId: "org-1" }), usePathname: () => "/org/org-1/products/p-1/chat" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => "" }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({ ...(await actual<object>()), useIsTabletUp: () => true, useIsDesktopUp: () => false }));

const net = vi.hoisted(() => ({ online: true, listeners: new Set<() => void>() }));
vi.mock("@/hooks/core/useOnline", () => ({
  useOnline: () => useSyncExternalStore((cb) => (net.listeners.add(cb), () => net.listeners.delete(cb)), () => net.online, () => true),
}));
const goOnline = (on: boolean) => act(() => { net.online = on; net.listeners.forEach((cb) => cb()); });

const memory = vi.hoisted(() => ({ picks: undefined as unknown, sets: undefined as unknown }));
vi.mock("@/lib/offline/draft-store", async (original) => {
  const real = await original<typeof import("@/lib/offline/draft-store")>();
  memory.picks = real.memoryChatBackend();
  memory.sets = real.memoryChatBackend();
  return { ...real, browserPicksBackend: () => memory.picks, browserSetsBackend: () => memory.sets, browserBackend: () => real.memoryBackend() };
});

const api = vi.hoisted(() => ({
  calls: [] as Array<{ url: string; method: string; body?: any }>,
  handlers: [] as Array<(url: string, method: string, body: any) => unknown | undefined>,
}));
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
const uploads = vi.hoisted(() => ({ batch: vi.fn() }));
vi.mock("@/lib/image/upload-batch", () => ({ uploadBatch: uploads.batch }));
vi.mock("@/lib/image/capture-checks", () => ({ analyseCapture: async () => null }));
if (!URL.createObjectURL) URL.createObjectURL = () => "blob:x";
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;
Element.prototype.scrollIntoView = vi.fn();

const { ChatScreen } = await import("@/components/listing/chat/ChatScreen");
const { walkQuestions, firstOpenIndex, setOfPicks, answeredInForm } = await import("@/components/listing/chat/chat-walk");
const { failureOfSet, whoChanged, SET_FAILURE } = await import("@/components/listing/chat/chat-conflict");
const { photoNote } = await import("@/components/listing/chat/chat-photos");
const { unreadableWords } = await import("@/components/listing/chat/useCardRead");

const msg = (over: Partial<ChatMessageDTO> & { id: string }): ChatMessageDTO => ({
  createdAt: "2026-12-20T10:00:00.000Z", author: { kind: CHAT_AUTHOR.CHAT, name: null, mine: false },
  kind: CHAT_MESSAGE_KIND.CHAT_SENTENCE, text: null, sentence: null, facts: [], setKind: null, ...over,
});
const choice = (key: string, label: string, options: string[], section: string = QUESTION_SECTION.REQUIRED): ChatQuestion =>
  ({ key, label, answer: "choice", unit: null, options: options.map((o) => ({ key: o.toLowerCase(), label: o })), askedBy: ["store"], step: "details", section }) as never;
const sleeve = choice("sleeveLength", "Sleeve length", ["Full", "Three-quarter", "Half"]);
const fit = choice("fit", "Fit", ["Straight", "Loose"]);
const care = choice("careInstructions", "Wash care", ["Hand wash", "Machine wash"], QUESTION_SECTION.TYPE);
const amazon = choice("barcode", "Barcode", ["x"], QUESTION_SECTION.MARKETPLACE);
const minimum = (key: string): ChatQuestion => ({ key, answer: MINIMUM_ANSWER, unit: null, options: [], askedBy: ["store"], step: "details", section: QUESTION_SECTION.MINIMUM }) as never;

const chatOf = (over: Partial<ChatDTO> = {}): ChatDTO => ({
  chatId: "c-1", language: CHAT_LANGUAGE.EN,
  product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, missing: [] },
  messages: [msg({ id: "m1", sentence: CHAT_SENTENCE.OPENED_EXISTING })],
  hasMore: false, questions: [sleeve, fit, care], noType: false, packOf: false, ready: false,
  reading: { available: true, refusal: null, until: null }, ...over,
});
const summary = { name: "Rayon kurta", thumbnail: null, price: 49900, archived: false };
const categories = [{ id: "cat-1", name: "Kurtas", parentId: null }];
const renderChat = (over: Partial<Parameters<typeof ChatScreen>[0]> = {}) =>
  render(<ChatScreen orgId="org-1" orgCode="ORG" categories={categories} productId="p-1" team={false} initial={chatOf()} summary={summary} {...over} />);
const saved = (over: Partial<{ version: number; facts: string[]; messageId: string | null; undoAvailable: boolean }> = {}) =>
  ({ status: "saved", version: 3, facts: ["sleeveLength", "fit", "careInstructions"], messageId: "m-set", undoAvailable: true, replayed: false, ...over });
const sets = () => api.calls.filter((c) => c.url.endsWith("/chat/sets"));
const reread = (dto: ChatDTO) => (url: string, method: string) => (method === "GET" && /\/chat$/.test(url) ? dto : undefined);

/**
 * Most tests here are about the detail questions themselves, so they stand in for the shop saying yes to "Add more details"
 * as soon as it shows; the gate has its own test, which turns this off.
 */
const autoDetails = { on: true };
let detailsWatch: MutationObserver | null = null;
beforeEach(() => {
  autoDetails.on = true;
  detailsWatch?.disconnect();
  detailsWatch = new MutationObserver(() => {
    if (!autoDetails.on) return;
    const yes = Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Add more details");
    if (yes) fireEvent.click(yes);
  });
  detailsWatch.observe(document.body, { childList: true, subtree: true });
});

beforeEach(() => {
  api.calls.length = 0;
  api.handlers.length = 0;
  router.push.mockReset();
  toast.success.mockReset();
  uploads.batch.mockReset();
  net.online = true;
  (memory.picks as { all(): Promise<Array<{ key: string }>>; delete(k: string): Promise<void> }).all().then((rows) => rows.forEach((r) => (memory.picks as any).delete(r.key)));
  (memory.sets as any).all().then((rows: Array<{ key: string }>) => rows.forEach((r) => (memory.sets as any).delete(r.key)));
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
});

const card = () => screen.getByRole("region", { name: /Sleeve length|Fit|Wash care/ });

describe("the walk's order and what the dots count (A2, D2)", () => {
  it("asks required then the type's, leaves marketplace questions out of the dots, and never asks what was marked Not sure (A2)", () => {
    const all = [minimum(SALE_ITEM.PRICE), sleeve, fit, care, amazon];
    expect(walkQuestions(all, []).map((q) => q.key)).toEqual(["sleeveLength", "fit", "careInstructions"]);
    expect(walkQuestions(all, ["fit"]).map((q) => q.key)).toEqual(["sleeveLength", "careInstructions"]);
  });

  it("opens on the first question with no pick, skip or Not sure; past the last it is the review (A3)", () => {
    const walk = walkQuestions([sleeve, fit, care], []);
    const none = { answers: {}, skipped: [], notSure: [], muted: [] };
    expect(firstOpenIndex(walk, none)).toBe(0);
    expect(firstOpenIndex(walk, { ...none, answers: { sleeveLength: "full" }, notSure: ["fit"] })).toBe(2);
    expect(firstOpenIndex(walk, { ...none, answers: { sleeveLength: "full", fit: "loose", careInstructions: "hand wash" } })).toBe(3);
  });

  it("a set sends taps with no source and a read answer with the read's id (D3)", () => {
    const walk = walkQuestions([sleeve, fit], []);
    const work = { answers: { sleeveLength: "full", fit: "loose" }, skipped: [], notSure: [], muted: [], asks: { fit: "ask-9" } };
    expect(setOfPicks(walk, work, "s-1")).toEqual({ setId: "s-1", setKind: "ANSWERS", answers: { sleeveLength: "full", fit: "loose" }, sources: { fit: { askId: "ask-9" } } });
    expect(setOfPicks(walk, { ...work, asks: undefined }, "s-1")).not.toHaveProperty("sources");
  });

  it("a question the form answered since the last look is named, and one the shop picked is not (C10 Stale)", () => {
    const none = { answers: {}, skipped: [], notSure: [], muted: [] };
    expect(answeredInForm(["sleeveLength", "fit"], [fit], none)).toEqual(["sleeveLength"]);
    expect(answeredInForm(["sleeveLength", "fit"], [fit], { ...none, answers: { sleeveLength: "full" } })).toEqual([]);
  });
});

describe("a failed save says what it means (C9)", () => {
  it("no reply is a wait, someone else's change is a conflict, a refusal keeps its reason, anything else is retried", () => {
    expect(failureOfSet(new ApiError("x", 0)).kind).toBe(SET_FAILURE.OFFLINE);
    const conflict = new ApiError("Aamir changed this product 2 min ago. You're seeing the newest copy.", 409, [{ path: VERSION_FIELD, message: "" }]);
    expect(failureOfSet(conflict)).toEqual({ kind: SET_FAILURE.CONFLICT, who: "Aamir changed this product 2 min ago." });
    expect(failureOfSet(new ApiError("Pick another", 400))).toEqual({ kind: SET_FAILURE.REFUSED, message: "Pick another" });
    expect(failureOfSet(new ApiError("This changed since — Undo isn't possible now.", 409)).kind).toBe(SET_FAILURE.REFUSED);
    expect(failureOfSet(new ApiError("down", 503)).kind).toBe(SET_FAILURE.FAILED);
    expect(failureOfSet(new Error("boom")).kind).toBe(SET_FAILURE.FAILED);
    expect(whoChanged("Someone changed this product. Reload")).toBe("Someone changed this product.");
  });

  it("the photo note says only what the phone checked (Q10)", () => {
    expect(photoNote(0, [])).toBeNull();
    expect(photoNote(2, [[], []])).toBe("2 photos · both look clear and bright. A close-up of the print helps buyers most.");
    expect(photoNote(2, [[], null])).toBe("2 photos");
    expect(photoNote(2, [[{ check: "dark", message: "Looks dark" }], []])).toBe("2 photos · Looks dark");
  });

  it("typed answers are not read while paused or off, in the signed-off words (C4 Refused, Q11)", () => {
    expect(unreadableWords({ available: true, refusal: null, until: null })).toBeNull();
    expect(unreadableWords({ available: false, refusal: "SHOP_MONEY", until: null })).toBe("Suggestions are paused, so I can't read typed answers right now — tap an answer above.");
    expect(unreadableWords({ available: false, refusal: "FEATURE_OFF", until: null })).toBe("Typed answers can't be read right now — tap an answer above.");
  });
});

describe("the question card: dots, Back, review and Save answers (A3, C4)", () => {
  it("three questions show three dots, a tap moves on, Back keeps the pick, the list shows all three and Save sends one set (A3)", async () => {
    api.handlers.push(reread(chatOf()), (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved() : undefined));
    renderChat();
    await waitFor(() => expect(screen.getByText("Question 1 of 3")).toBeInTheDocument());
    expect(screen.getByText("Buyers will want to know")).toBeInTheDocument();
    expect(card().querySelectorAll("ol li")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Three-quarter" }));
    expect(screen.getByText("Question 2 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "‹ Back" }));
    expect(screen.getByRole("button", { name: "Three-quarter" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Next ›" }));
    fireEvent.click(screen.getByRole("button", { name: "Loose" }));
    fireEvent.click(screen.getByRole("button", { name: "Hand wash" }));
    expect(screen.getByText("Check your answers before saving them.")).toBeInTheDocument();
    for (const row of ["Sleeve length", "Fit", "Wash care"]) expect(screen.getByText(new RegExp(`^${row}:`))).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Change" })[1]);
    expect(screen.getByText("Question 2 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Straight" }));
    expect(screen.getByText("Check your answers before saving them.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ setKind: "ANSWERS", seenVersion: 2, answers: { sleeveLength: "three-quarter", fit: "straight", careInstructions: "hand wash" } });
    expect(sets()[0].body).not.toHaveProperty("sources");
    expect(sets()[0].body.setId).toMatch(/.{8}/);
  });

  it("the first question's Back says so instead of moving (C4 Empty)", async () => {
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    fireEvent.click(screen.getByRole("button", { name: "‹ Back" }));
    expect(screen.getByText("This is the first question.")).toBeInTheDocument();
    expect(screen.getByText("Question 1 of 3")).toBeInTheDocument();
  });

  it("Skip then Not sure show in the review list and Not sure is not asked again after saving (C4 Partial)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["careInstructions"] }) : undefined), reread(chatOf({ questions: [sleeve, care] })));
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    fireEvent.click(screen.getByRole("button", { name: "Skip ›" }));
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
    fireEvent.click(screen.getByRole("button", { name: "Hand wash" }));
    expect(screen.getByText("Skipped")).toBeInTheDocument();
    expect(screen.getByText("Not sure")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body.answers).toEqual({ careInstructions: "hand wash" });
    await waitFor(() => expect(screen.getByText("Saved: wash care.")).toBeInTheDocument());
  });

  it("a product on sale says buyers see these as soon as the shop saves (C4 Success)", async () => {
    renderChat({ initial: chatOf({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: true, missing: [] }, questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Loose" }));
    expect(screen.getByText("Buyers see these as soon as you save.")).toBeInTheDocument();
  });

  it("picks are held on the phone: leaving and coming back opens on the next question with the pick still there (A3, Q14)", async () => {
    const first = renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    fireEvent.click(screen.getByRole("button", { name: "Half" }));
    await waitFor(async () => expect((await (memory.picks as any).all()).length).toBe(1));
    first.unmount();
    renderChat();
    await waitFor(() => expect(screen.getByText("Question 2 of 3")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "‹ Back" }));
    expect(screen.getByRole("button", { name: "Half" })).toHaveAttribute("aria-pressed", "true");
  });

  it("a many-answer question is one searchable dropdown, not a wall of chips (C4 Many items)", async () => {
    const colours = choice("colour", "Colour", Array.from({ length: 14 }, (_, i) => `Shade ${i + 1}`));
    renderChat({ initial: chatOf({ questions: [colours] }) });
    // Wait on the text first: a role query over the whole screen is slow enough to run out its own timeout here.
    await screen.findByText("Search the answers");
    const box = screen.getByRole("combobox");
    expect(box).toHaveTextContent("Colour");
    expect(screen.queryByRole("button", { name: "Shade 1" })).not.toBeInTheDocument();
    fireEvent.click(box);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the answers" }), { target: { value: "shade 14" } });
    expect(screen.getByRole("button", { name: "Shade 14" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Shade 1" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Shade 14" }));
    // A pick on the last question moves the card on to its review, which names the answer.
    await waitFor(() => expect(screen.getByText("Shade 14")).toBeInTheDocument());
  });

  it("the optional details wait behind 'Add more details': nothing is asked until the shop says yes", async () => {
    autoDetails.on = false;
    const style = choice("style", "Style", ["Casual", "Festive"], QUESTION_SECTION.TYPE);
    renderChat({ initial: chatOf({ questions: [style, care] }) });
    const yes = await screen.findByRole("button", { name: "Add more details" });
    expect(screen.queryByText("Question 1 of 2")).not.toBeInTheDocument();
    fireEvent.click(yes);
    await waitFor(() => expect(screen.getByText("Question 1 of 2")).toBeInTheDocument());
  });

  it("the form answered a question meanwhile: it drops out, the dots recount and the chat says so once (C4 Stale, C10)", async () => {
    await (memory.picks as any).put("p-1|answers", { answers: {}, skipped: [], notSure: [], muted: [], seen: ["sleeveLength", "fit", "careInstructions"] });
    renderChat({ initial: chatOf({ questions: [fit, care] }) });
    await waitFor(() => expect(screen.getByText("Question 1 of 2")).toBeInTheDocument());
    expect(screen.getByText("Saved in the form: sleeve length.")).toBeInTheDocument();
  });
});

describe("a saved set: the line, Undo and its refusal (C4 Success, Q3)", () => {
  const saveAll = async () => {
    renderChat({ initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Loose" }));
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
  };

  it("the reply is in the chat at once, with no Undo under it (the owner, 2026-12-31: a change is made again in the preview)", async () => {
    api.handlers.push(
      (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["fit"] }) : undefined),
      (url, method) => (url.endsWith("/chat/undo") && method === "POST" ? { version: 4, facts: ["fit"], messageId: "m-undo" } : undefined),
      reread(chatOf({ questions: [fit] })),
    );
    await saveAll();
    await waitFor(() => expect(screen.getByText("Saved: fit.")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });


  it("a save that failed keeps the picks and says so, then Try again sends the same set (C4 Retryable error)", async () => {
    let first = true;
    api.handlers.push((url, method) => {
      if (!url.endsWith("/chat/sets") || method !== "POST") return undefined;
      if (first) { first = false; return new ApiError("down", 503); }
      return saved({ facts: ["fit"] });
    }, reread(chatOf({ questions: [fit] })));
    await saveAll();
    await waitFor(() => expect(screen.getByText("Couldn't save these just now. Your answers are kept — try again.")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(sets()).toHaveLength(2));
    expect(sets()[1].body.setId).toBe(sets()[0].body.setId);
    await waitFor(() => expect(screen.getByText("Saved: fit.")).toBeInTheDocument());
  });

  it("a refused answer shows its reason and the card again (C9 Terminal error)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? new ApiError("That answer isn't one this question takes.", 400) : undefined));
    await saveAll();
    await waitFor(() => expect(screen.getByText("That answer isn't one this question takes.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("offline: Not sent yet, then sent in order (A15, C9)", () => {
  it("a set made with no connection says 'Not sent yet' and 'Not saved yet — we'll keep trying.', and goes when it is back, each on the version before it (A15)", async () => {
    api.handlers.push(
      (url, method) => {
        if (!url.endsWith("/chat/sets") || method !== "POST") return undefined;
        return saved({ version: sets().length === 1 ? 3 : 4, messageId: `m-${sets().length}`, facts: ["fit"] });
      },
      reread(chatOf({ questions: [fit], product: { id: "p-1", name: "Rayon kurta", version: 4, onSale: false, missing: [] } })),
    );
    goOnline(false);
    renderChat({ initial: chatOf({ questions: [fit, care] }) });
    await waitFor(() => screen.getByText("Question 1 of 2"));
    fireEvent.click(screen.getByRole("button", { name: "Loose" }));
    fireEvent.click(screen.getByRole("button", { name: "Hand wash" }));
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(screen.getByText("Not sent yet")).toBeInTheDocument());
    expect(screen.getByText("Not saved yet — we'll keep trying.")).toBeInTheDocument();
    expect(sets()).toHaveLength(0);
    expect((await (memory.sets as any).all()).length).toBe(1);
    goOnline(true);
    await waitFor(() => expect(sets()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("Not sent yet")).not.toBeInTheDocument());
    expect(screen.queryByText("Not saved yet — we'll keep trying.")).not.toBeInTheDocument();
    expect((await (memory.sets as any).all()).length).toBe(0);
  });

  it("sets left on the phone when the app closed go when the next visit has a connection (A15)", async () => {
    await (memory.sets as any).put("p-1|late-set-1", { key: "p-1|late-set-1", productId: "p-1", input: { setId: "late-set-1", setKind: "ANSWERS", answers: { fit: "loose" } }, wasOnSale: false, at: 1 });
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["fit"] }) : undefined), reread(chatOf({ questions: [care] })));
    renderChat({ initial: chatOf({ questions: [fit, care] }) });
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ setId: "late-set-1", seenVersion: 2, answers: { fit: "loose" } });
  });

  it("someone else changed it: it says who and asks which to keep, and Keep mine sends the set again on the newer copy (A15, C9 Refused)", async () => {
    let tries = 0;
    api.handlers.push(
      (url, method) => {
        if (!url.endsWith("/chat/sets") || method !== "POST") return undefined;
        tries += 1;
        if (tries === 1) return new ApiError("Aamir changed this product 2 min ago. You're seeing the newest copy.", 409, [{ path: VERSION_FIELD, message: "" }]);
        return saved({ version: 6, facts: ["fit"] });
      },
      reread(chatOf({ questions: [fit], product: { id: "p-1", name: "Rayon kurta", version: 5, onSale: false, missing: [] } })),
    );
    renderChat({ initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Loose" }));
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(screen.getByText(/Aamir changed this product 2 min ago\. Which should it be\?/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Keep mine" }));
    await waitFor(() => expect(sets()).toHaveLength(2));
    expect(sets()[1].body).toMatchObject({ seenVersion: 5, setId: sets()[0].body.setId });
    await waitFor(() => expect(screen.queryByText(/Which should it be\?/)).not.toBeInTheDocument());
  });

  it("choosing theirs leaves the set behind and sends nothing more (C9 Refused)", async () => {
    api.handlers.push(
      (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? new ApiError("Aamir changed this product 2 min ago. You're seeing the newest copy.", 409, [{ path: VERSION_FIELD, message: "" }]) : undefined),
      reread(chatOf({ questions: [fit], product: { id: "p-1", name: "Rayon kurta", version: 5, onSale: false, missing: [] } })),
    );
    renderChat({ initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Loose" }));
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => screen.getByRole("button", { name: "Use theirs" }));
    fireEvent.click(screen.getByRole("button", { name: "Use theirs" }));
    await waitFor(() => expect(screen.queryByText(/Which should it be\?/)).not.toBeInTheDocument());
    expect(sets()).toHaveLength(1);
    expect((await (memory.sets as any).all()).length).toBe(0);
  });

  it("put on sale on another device while sets waited: Send changes it for buyers, Discard drops them (C9 Stale)", async () => {
    await (memory.sets as any).put("p-1|stale-set-1", { key: "p-1|stale-set-1", productId: "p-1", input: { setId: "stale-set-1", setKind: "ANSWERS", answers: { fit: "loose" } }, wasOnSale: false, at: 1 });
    api.handlers.push(
      (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["fit"] }) : undefined),
      reread(chatOf({ questions: [care], product: { id: "p-1", name: "Rayon kurta", version: 7, onSale: true, missing: [] } })),
    );
    renderChat({ initial: chatOf({ questions: [fit, care], product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: true, missing: [] } }) });
    await waitFor(() => expect(screen.getByText("This was put on sale on another device. Your waiting answers will change it for buyers — send them?")).toBeInTheDocument());
    expect(sets()).toHaveLength(0);
    // The message box's send button carries the same name: this one is the question's.
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body.answers).toEqual({ fit: "loose" });
  });

  it("Discard on that question drops the waiting set and sends nothing (C9 Stale)", async () => {
    await (memory.sets as any).put("p-1|stale-set-2", { key: "p-1|stale-set-2", productId: "p-1", input: { setId: "stale-set-2", setKind: "ANSWERS", answers: { fit: "loose" } }, wasOnSale: false, at: 1 });
    renderChat({ initial: chatOf({ questions: [fit], product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: true, missing: [] } }) });
    await waitFor(() => screen.getByRole("button", { name: "Discard" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.queryByText(/put on sale on another device/)).not.toBeInTheDocument());
    expect(sets()).toHaveLength(0);
    expect((await (memory.sets as any).all()).length).toBe(0);
  });
});

describe("Switch to form saves the picks first (A9, Q14)", () => {
  it("two answers so far are sent as a set, then the form opens, and the shop is told they are saved (A9)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["sleeveLength", "fit"] }) : undefined), (url) => (url.endsWith("/chat/switch") ? { ok: true } : undefined), reread(chatOf({ questions: [care] })));
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    fireEvent.click(screen.getByRole("button", { name: "Full" }));
    fireEvent.click(screen.getByRole("button", { name: "Loose" }));
    fireEvent.click(screen.getByRole("button", { name: "Switch to form" }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(sets()).toHaveLength(1);
    expect(sets()[0].body.answers).toEqual({ sleeveLength: "full", fit: "loose" });
    expect(toast.success).toHaveBeenCalledWith("Your 2 answers so far are saved.");
    expect(api.calls.indexOf(sets()[0] as never)).toBeLessThan(api.calls.findIndex((c) => c.url.endsWith("/chat/switch")));
  });

  it("with nothing picked it goes straight to the form and sends no set", async () => {
    api.handlers.push((url) => (url.endsWith("/chat/switch") ? { ok: true } : undefined));
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    fireEvent.click(screen.getByRole("button", { name: "Switch to form" }));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(sets()).toHaveLength(0);
  });
});

describe("Other: a typed answer is shown back before it counts (A4, C4)", () => {
  const read = (key: string, label: string) => ({ askId: "ask-1", intent: "ANSWER", language: "HINGLISH", fact: { key: "fit", label: "Fit" }, answers: [{ key, label }], replayed: false });

  it("'suti hai' reads back as 'Fit: Loose?', Yes picks it, and the set names the read it came from (A4)", async () => {
    api.handlers.push(
      (url, method) => (url.endsWith("/chat/read") && method === "POST" ? read("loose", "Loose") : undefined),
      (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["fit"] }) : undefined),
      reread(chatOf({ questions: [fit] })),
    );
    renderChat({ initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Other" }));
    fireEvent.change(screen.getByLabelText("Type your answer"), { target: { value: "suti hai" } });
    fireEvent.click(screen.getByRole("button", { name: "Use this answer" }));
    await waitFor(() => expect(screen.getByText("Fit: Loose?")).toBeInTheDocument());
    expect(api.calls.find((c) => c.url.endsWith("/chat/read"))?.body).toMatchObject({ text: "suti hai", factKey: "fit" });
    expect(sets()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ answers: { fit: "loose" }, sources: { fit: { askId: "ask-1" } } });
  });

  it("'No, ask again' takes nothing, and each try is a fresh ask id (A4, U3)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/read") && method === "POST" ? read("loose", "Loose") : undefined));
    renderChat({ initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Other" }));
    for (let i = 0; i < 2; i += 1) {
      fireEvent.change(screen.getByLabelText("Type your answer"), { target: { value: "suti hai" } });
      fireEvent.click(screen.getByRole("button", { name: "Use this answer" }));
      await waitFor(() => screen.getByRole("button", { name: "No, ask again" }));
      fireEvent.click(screen.getByRole("button", { name: "No, ask again" }));
    }
    const asks = api.calls.filter((c) => c.url.endsWith("/chat/read")).map((c) => c.body.askId);
    expect(asks).toHaveLength(2);
    expect(asks[0]).not.toBe(asks[1]);
    expect(screen.getByRole("button", { name: "Loose" })).toHaveAttribute("aria-pressed", "false");
  });

  it("an answer that fits nothing says so in the chat's words and shows the card again (C4 Refused)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/read") && method === "POST" ? { askId: "a", intent: "NONE", language: null, replayed: false } : undefined));
    renderChat({ initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Other" }));
    fireEvent.change(screen.getByLabelText("Type your answer"), { target: { value: "xyz" } });
    fireEvent.click(screen.getByRole("button", { name: "Use this answer" }));
    await waitFor(() => expect(screen.getByText("I couldn't match that to Fit. Pick one of these, or say it another way.")).toBeInTheDocument());
  });

  it("with suggestions paused nothing is called and the shop is asked to tap (A12, C4 Refused)", async () => {
    renderChat({ initial: chatOf({ questions: [fit], reading: { available: false, refusal: "SHOP_MONEY", until: null } }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Other" }));
    fireEvent.change(screen.getByLabelText("Type your answer"), { target: { value: "suti hai" } });
    fireEvent.click(screen.getByRole("button", { name: "Use this answer" }));
    await waitFor(() => expect(screen.getByText("Suggestions are paused, so I can't read typed answers right now — tap an answer above.")).toBeInTheDocument());
    expect(api.calls.filter((c) => c.url.endsWith("/chat/read"))).toHaveLength(0);
  });

  it("the team has no typed reading: no Other on its card (R14)", async () => {
    renderChat({ team: true, initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    expect(screen.queryByRole("button", { name: "Other" })).not.toBeInTheDocument();
  });
});

describe("a new product: photos, the suggestion, then the questions (A1, C2, C3)", () => {
  const draftReply = { id: "p-9", version: 1, lastEditedAt: new Date(), draftStep: null, putOnSaleAt: null };
  const made = chatOf({ product: { id: "p-9", name: null, version: 1, onSale: false, missing: ["name", "category"] }, messages: [msg({ id: "f1", sentence: CHAT_SENTENCE.OPENED_NEW })], questions: [minimum(SALE_ITEM.CATEGORY), minimum(SALE_ITEM.NAME)], noType: true });
  const written = {
    askId: "x", status: "written", writingId: "w1", offers: { name: "Cotton kurta", description: "Block print.", keyFeatures: ["Cotton"], categoryId: "cat-1" }, applied: ["name", "description"], dropped: [], contactStripped: false,
    onSale: false, photosUsed: 2, askedOnProduct: 1, questions: [], questionsTotal: 0, usage: { today: 1, thisMonth: 1, dailyLimit: 10, monthlyLimit: 100, dayLeft: 9, monthLeft: 99, left: 9, limitedBy: "day", showCount: false, standing: null }, replayed: false,
  };
  const wire = () => api.handlers.push(
    (url, method) => (method === "POST" && url.endsWith("/products/drafts") ? draftReply : undefined),
    (url, method) => (method === "PATCH" && url.endsWith("/draft") ? { ...draftReply, version: 2 } : undefined),
    (url, method) => (method === "GET" && url.includes("/p-9/chat") ? made : undefined),
    (url, method) => (method === "POST" && url.endsWith("/suggest") ? written : undefined),
    (url) => (url.endsWith("/assist/usage") ? written.usage : undefined),
  );
  const addTwo = async () => {
    uploads.batch.mockImplementation(async (files: File[]) => ({ urls: files.map((f) => `https://cdn.example.com/${f.name}`), assetIds: files.map(() => null), failed: [], firstError: null, reused: 0 }));
    fireEvent.click(screen.getByRole("button", { name: "Add photos" }));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["a"], "front.jpg", { type: "image/jpeg" }), new File(["b"], "back.jpg", { type: "image/jpeg" })] } });
    });
  };
  /** Two photos, then Write it for me, as a shop does: nothing is made or read before the tap. */
  const addTwoAndClose = async () => {
    await addTwo();
    fireEvent.click(screen.getByRole("button", { name: "Write it for me" }));
  };
  /** The chat as read once something was written: the saved name, words and both photos, as the server returns them. */
  const writtenChat = chatOf({ product: { id: "p-9", name: "Cotton kurta", description: "Block print.", keyFeatures: ["Cotton"], version: 2, onSale: false, missing: [], media: [{ kind: "IMAGE", ref: "https://cdn.example.com/front.jpg", isThumbnail: true }, { kind: "IMAGE", ref: "https://cdn.example.com/back.jpg", isThumbnail: false }] }, messages: [msg({ id: "f1", sentence: CHAT_SENTENCE.OPENED_NEW })], questions: [] });

  it("opens with the first message and no request; Add photos shows the sheet with four slots and the notes box (A1, C2 First use)", () => {
    renderChat({ productId: null, initial: null, summary: null });
    expect(screen.queryByText("Add your photos")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add photos" }));
    expect(screen.getByText("Add your photos")).toBeInTheDocument();
    for (const slot of ["Front", "Back", "Close-up", "Label"]) expect(screen.getByRole("button", { name: `Add a photo: ${slot}` })).toBeInTheDocument();
    expect(screen.getByLabelText("Tell us about it")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Write it for me" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'll write it myself" })).toBeInTheDocument();
    // Opening the sheet reads only what is left of the shop's limits; no draft is made and nothing is written.
    expect(api.calls.filter((c) => c.method !== "GET" || !c.url.endsWith("/assist/usage"))).toEqual([]);
  });

  it("Write it for me with no photo says to add one first and calls nothing (C2 Empty)", async () => {
    renderChat({ productId: null, initial: null, summary: null });
    fireEvent.click(screen.getByRole("button", { name: "Add photos" }));
    fireEvent.click(screen.getByRole("button", { name: "Write it for me" }));
    await waitFor(() => expect(screen.getByText("Add a photo first — we write from your photos.")).toBeInTheDocument());
    expect(api.calls.filter((c) => c.url.endsWith("/suggest"))).toHaveLength(0);
  });

  it("photos alone make nothing; Write it for me makes the draft with both photos (one request), then reads them (auto-listing)", async () => {
    wire();
    const replace = vi.spyOn(window.history, "replaceState");
    renderChat({ productId: null, initial: null, summary: null });
    await addTwo();
    // The sheet stays open and nothing is made or read until the shop taps.
    expect(screen.getByText("Add your photos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(api.calls.filter((c) => c.url.endsWith("/products/drafts") || c.url.endsWith("/suggest"))).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Write it for me" }));
    await waitFor(() => expect(api.calls.filter((c) => c.url.endsWith("/products/drafts"))).toHaveLength(1));
    const create = api.calls.find((c) => c.url.endsWith("/products/drafts"))!;
    expect(create.body.media).toEqual([expect.objectContaining({ ref: "https://cdn.example.com/front.jpg", isThumbnail: true }), expect.objectContaining({ ref: "https://cdn.example.com/back.jpg", isThumbnail: false })]);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(null, "", "/org/org-1/products/p-9/chat"));
    await waitFor(() => expect(api.calls.filter((c) => c.url.endsWith("/suggest"))).toHaveLength(1));
    // The words land on the draft and show in the preview; the chat holds no copy of them with its own buttons.
    await waitFor(() => expect(api.calls.filter((c) => c.url.includes("/p-9/chat")).length).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: "Change" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use this" })).not.toBeInTheDocument();
    replace.mockRestore();
  });

  it("the preview shows every photo and the key features, and Edit there changes the name with a field set", async () => {
    api.handlers.push(
      (url, method) => (method === "GET" && url.includes("/p-9/chat") ? writtenChat : undefined),
      (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["name"] }) : undefined),
    );
    renderChat({ productId: "p-9", initial: writtenChat, summary: null });
    const preview = await screen.findByRole("region", { name: "As buyers will see it" });
    // The cover and one thumbnail per photo: both photos, not just the cover.
    expect(preview.querySelectorAll("img").length).toBeGreaterThanOrEqual(3);
    expect(within(preview).getByText("Cotton")).toBeInTheDocument();
    fireEvent.click(within(preview).getByRole("button", { name: "Edit name" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Block print kurta" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ setKind: "ANSWERS", fields: { name: "Block print kurta" } });
  });

  it("a reading that fails is tried again on its own, twice; after the third failure Try again is the shop's, and it works", async () => {
    wire();
    let left = 3;
    api.handlers.unshift((url, method) => {
      if (method !== "POST" || !url.endsWith("/suggest") || left === 0) return undefined;
      left -= 1;
      return { ...written, status: "unavailable", offers: {}, applied: [] };
    });
    renderChat({ productId: null, initial: null, summary: null });
    await addTwoAndClose();
    await waitFor(() => expect(screen.getByText("That didn't work. Trying again (2 of 3)…")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("That didn't work. Trying again (3 of 3)…")).toBeInTheDocument(), { timeout: 5_000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument(), { timeout: 8_000 });
    expect(api.calls.filter((c) => c.url.endsWith("/suggest"))).toHaveLength(3);
    // Nothing came back, so there is no "what we wrote" card over an empty list.
    expect(screen.queryByText("Here's what we could write. Check it and change anything.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.calls.filter((c) => c.url.endsWith("/suggest"))).toHaveLength(4));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument());
  }, 20_000);

  it("with nothing usable it says so and offers Try again and Fill it in myself (C3 Empty)", async () => {
    wire();
    api.handlers.unshift((url, method) => (method === "POST" && url.endsWith("/suggest") ? { ...written, status: "nothing_usable", offers: {}, applied: [] } : undefined));
    renderChat({ productId: null, initial: null, summary: null });
    await addTwoAndClose();
    await waitFor(() => expect(screen.getByText("We couldn't use what came back. Fill it in yourself, or try again.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fill it in myself" })).toBeInTheDocument();
  });

  it("a limit says its words, then 'Meanwhile — what is it?' so the questions go on (C3 Refused)", async () => {
    wire();
    api.handlers.unshift((url, method) => (method === "POST" && url.endsWith("/suggest") ? new ApiError("You've used today's 10. More tomorrow.", 429, [{ path: "reason", message: "SHOP_DAY" }]) : undefined));
    renderChat({ productId: null, initial: null, summary: null });
    await addTwoAndClose();
    await waitFor(() => expect(screen.getByText("You've used today's 10. More tomorrow.")).toBeInTheDocument());
    expect(screen.getByText("Meanwhile — what is it?")).toBeInTheDocument();
    // The draft is made by the tap now, so the questions arrive with the chat's next read.
    expect(await screen.findByText("What is it?")).toBeInTheDocument();
  });

  it("'Fill it in myself' after an unusable reading asks 'What is it?' with Needed first, and the reading is not asked again (Q12)", async () => {
    wire();
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["name"] }) : undefined));
    api.handlers.unshift((url, method) => (method === "POST" && url.endsWith("/suggest") ? { ...written, status: "nothing_usable", offers: {}, applied: [] } : undefined));
    renderChat({ productId: null, initial: null, summary: null });
    await addTwoAndClose();
    await waitFor(() => screen.getByRole("button", { name: "Fill it in myself" }));
    fireEvent.click(screen.getByRole("button", { name: "Fill it in myself" }));
    await waitFor(() => expect(screen.getByText("Needed first")).toBeInTheDocument());
    expect(screen.getByText("What is it?")).toBeInTheDocument();
    // The reading ran once on its own and was not asked for again.
    expect(api.calls.filter((c) => c.url.endsWith("/suggest"))).toHaveLength(1);
  });

  it("an offline photo waits ('Waiting to upload') and Write it for me gives the offline line (C2 Retryable error)", async () => {
    goOnline(false);
    renderChat({ productId: null, initial: null, summary: null });
    fireEvent.click(screen.getByRole("button", { name: "Add photos" }));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["a"], "front.jpg", { type: "image/jpeg" })] } });
    });
    expect(screen.getByText("Waiting to upload")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Write it for me" }));
    await waitFor(() => expect(screen.getAllByText(/You're offline/).length).toBeGreaterThan(0));
    expect(api.calls.filter((c) => !c.url.endsWith("/assist/usage"))).toEqual([]);
  });

  it("a file that cannot be used is refused on its slot with a Remove (C2 Terminal error)", async () => {
    renderChat({ productId: null, initial: null, summary: null });
    fireEvent.click(screen.getByRole("button", { name: "Add photos" }));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["a"], "doc.pdf", { type: "application/pdf" })] } });
    });
    expect(screen.getByText(/Invalid file type/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText(/Invalid file type/)).not.toBeInTheDocument();
  });
});

describe("the team's cards (A13, R14)", () => {
  it("a team set goes through the admin twin with the reason, and is refused with none (R14)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/api/admin/products/p-1/chat/sets") && method === "POST" ? saved({ facts: ["fit"] }) : undefined), (url) => (url.endsWith("/api/admin/products/p-1/chat") ? chatOf({ questions: [fit] }) : undefined));
    renderChat({ team: true, initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Loose" }));
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(screen.getByText("Say why — the shop will read it.")).toBeInTheDocument());
    expect(api.calls.filter((c) => c.url.endsWith("/chat/sets"))).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Why are you changing this?"), { target: { value: "Shop asked us" } });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.calls.filter((c) => c.url.endsWith("/chat/sets"))).toHaveLength(1));
    expect(api.calls.find((c) => c.url.endsWith("/chat/sets"))?.body).toMatchObject({ reason: "Shop asked us", answers: { fit: "loose" } });
  });
});
