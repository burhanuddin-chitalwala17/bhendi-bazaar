/**
 * The chat's typed reading, numbers card, Same as…, ready line and marketplaces (listing-chat U6: C5-C8; A4-A8, A11-A14). Routes are stubbed at `apiRequest`, the device's database is in memory, and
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
const wide = vi.hoisted(() => ({ desktop: false }));
vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({ ...(await actual<object>()), useIsTabletUp: () => true, useIsDesktopUp: () => wide.desktop }));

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
const { RemoveDraftSheet } = await import("@/components/shared/forms/product/RemoveDraftSheet");
const { boxesFromRead, gramsOf, numbersToSend, rupeesOf } = await import("@/components/listing/chat/chat-numbers");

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
  wide.desktop = false;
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


const fabric = choice("material", "Fabric", ["Cotton", "Silk", "Rayon"], QUESTION_SECTION.TYPE);
const amazonBarcode = ({ ...choice("brand", "Brand", ["Own brand", "No brand"], QUESTION_SECTION.MARKETPLACE), askedBy: ["amazon"] }) as ChatQuestion;
const locations = [{ id: "loc-1", name: "Home, Kurla", isActive: true }];
const readsAs = (reply: Record<string, unknown>) => (url: string, method: string) => (url.endsWith("/chat/read") && method === "POST" ? { askId: "x", language: "EN", replayed: false, ...reply } : undefined);
const reads = () => api.calls.filter((c) => c.url.endsWith("/chat/read"));
const type = (text: string) => fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: text } });
const sendMessage = () => fireEvent.click(screen.getByRole("button", { name: "Send" }));
const numbersChat = (over: Partial<ChatDTO> = {}) =>
  chatOf({ questions: [minimum(SALE_ITEM.PRICE), minimum(SALE_ITEM.STOCK), minimum(SALE_ITEM.WEIGHT)], product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, categoryId: "cat-1", stock: [], missing: ["price", "stock", "weight"] }, packOf: true, ...over });

describe("typed words are read, shown back and taken only on Yes (A4, A11, A12)", () => {
  it("'suti hai' for fabric is shown back as 'Fabric: Cotton?', nothing is saved until Yes, and the save names the read (A4)", async () => {
    api.handlers.push(readsAs({ askId: "ask-1", intent: "ANSWER", fact: { key: "material", label: "Fabric" }, answers: [{ key: "cotton", label: "Cotton" }] }), (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["material"] }) : undefined), reread(chatOf({ questions: [fabric] })));
    renderChat({ initial: chatOf({ questions: [fabric] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    type("suti hai");
    sendMessage();
    await waitFor(() => expect(screen.getByText("Fabric: Cotton?")).toBeInTheDocument());
    expect(sets()).toHaveLength(0);
    expect(reads()[0].body).toMatchObject({ text: "suti hai", factKey: "material" });
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(screen.getByText("Check your answers before saving them.")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ answers: { material: "cotton" }, sources: { material: { askId: "ask-1" } } });
  });

  it("No, ask again takes nothing and a second read sends a fresh ask id (A4)", async () => {
    api.handlers.push(readsAs({ intent: "ANSWER", fact: { key: "material", label: "Fabric" }, answers: [{ key: "silk", label: "Silk" }] }), reread(chatOf({ questions: [fabric] })));
    renderChat({ initial: chatOf({ questions: [fabric] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    type("resham");
    sendMessage();
    await waitFor(() => screen.getByText("Fabric: Silk?"));
    fireEvent.click(screen.getByRole("button", { name: "No, ask again" }));
    expect(screen.queryByText("Fabric: Silk?")).not.toBeInTheDocument();
    type("resham");
    sendMessage();
    await waitFor(() => expect(reads()).toHaveLength(2));
    expect(reads()[0].body.askId).not.toBe(reads()[1].body.askId);
    expect(sets()).toHaveLength(0);
  });

  it("a change to the name is shown back and sent as a field set on Yes (R5)", async () => {
    api.handlers.push(readsAs({ intent: "FIELD", field: "name", text: "Block print kurta" }), (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["name"] }) : undefined), reread(chatOf()));
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    type("naam badal ke block print kurta karo");
    sendMessage();
    await waitFor(() => expect(screen.getByText('Change the name to "Block print kurta"?')).toBeInTheDocument());
    expect(sets()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ setKind: "ANSWERS", fields: { name: "Block print kurta" } });
  });

  it("a message that fits nothing says so in the chat's words and the card is asked again (C4 Refused)", async () => {
    api.handlers.push(readsAs({ intent: "NONE" }), reread(chatOf()));
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    type("hmm");
    sendMessage();
    await waitFor(() => expect(screen.getByText("I couldn't match that to Sleeve length. Pick one of these, or say it another way.")).toBeInTheDocument());
    expect(screen.getByText("Question 1 of 3")).toBeInTheDocument();
  });

  it("the answer line is in the chat's language and the card stays English (A7)", async () => {
    api.handlers.push(readsAs({ language: "GU", intent: "ANSWER", fact: { key: "material", label: "Fabric" }, answers: [{ key: "cotton", label: "Cotton" }] }), reread(chatOf({ questions: [fabric] })));
    renderChat({ initial: chatOf({ language: "GU", questions: [fabric] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    type("sutar chhe");
    sendMessage();
    await waitFor(() => expect(screen.getByText("Fabric: Cotton?")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Cotton" })).toBeInTheDocument();
    expect(screen.getByText("Buyers will want to know")).toBeInTheDocument();
  });

  it("a Gujarati chat words its saved line in Gujarati and an English one does not (A7, D8)", async () => {
    const line = msg({ id: "s1", kind: CHAT_MESSAGE_KIND.SAVED_SET, facts: ["fit"], author: { kind: CHAT_AUTHOR.SHOP, name: null, mine: true } });
    renderChat({ initial: chatOf({ language: "GU", questions: [fit], messages: [line] }) });
    await waitFor(() => expect(screen.getByText(/સેવ થયું: fit\./)).toBeInTheDocument());
  });

  it("the shop's own contact details left out are said so (programme Q35)", async () => {
    api.handlers.push(readsAs({ intent: "FIELD", field: "description", text: "Soft cotton kurta", contactStripped: true }), reread(chatOf()));
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    type("soft cotton kurta call 9876543210");
    sendMessage();
    await waitFor(() => expect(screen.getByText("I left out contact details — buyers reach you through Bhendi-Bazaar.Com.")).toBeInTheDocument());
  });

  it("an off-topic message is answered by the server's line with Help and saves nothing (A11, R12)", async () => {
    const off = chatOf({ messages: [msg({ id: "m1", sentence: CHAT_SENTENCE.OPENED_EXISTING }), msg({ id: "m2", sentence: CHAT_SENTENCE.OFF_TOPIC })] });
    api.handlers.push(readsAs({ intent: "OFF_TOPIC" }), reread(off));
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    type("How do I ship?");
    sendMessage();
    await waitFor(() => expect(screen.getByText("I can help with this product's listing — for anything else, use Help.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Help" })).toBeInTheDocument();
    expect(sets()).toHaveLength(0);
  });

  it("a Hindi chat words the off-topic line in Hindi, with Help still a button (A7, A11)", async () => {
    const off = chatOf({ language: "HI", messages: [msg({ id: "m2", sentence: CHAT_SENTENCE.OFF_TOPIC })] });
    renderChat({ initial: off });
    await waitFor(() => expect(screen.getByText(/Help देखिए/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Help" })).toBeInTheDocument();
  });

  it("with suggestions paused nothing is read, the typed words stay in the chat and a tap is asked for (A12, Q11)", async () => {
    api.handlers.push(reread(chatOf()));
    renderChat({ initial: chatOf({ reading: { available: false, refusal: "SHOP_MONEY", until: null } }) });
    await waitFor(() => screen.getByText("Question 1 of 3"));
    type("half sleeve");
    sendMessage();
    await waitFor(() => expect(screen.getByText("Suggestions are paused, so I can't read typed answers right now — tap an answer above.")).toBeInTheDocument());
    expect(reads()).toHaveLength(0);
    expect(screen.getByText("half sleeve")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Half" }));
    expect(screen.getByText("Question 2 of 3")).toBeInTheDocument();
  });

  it("with the feature off the words are 'Typed answers can't be read right now' (A12, C4 Refused)", async () => {
    renderChat({ initial: chatOf({ reading: { available: false, refusal: "FEATURE_OFF", until: null } }) });
    await waitFor(() => screen.getByText("Question 1 of 3"));
    type("half sleeve");
    sendMessage();
    await waitFor(() => expect(screen.getByText("Typed answers can't be read right now — tap an answer above.")).toBeInTheDocument());
    expect(reads()).toHaveLength(0);
  });

  it("a read still out after 3 seconds says 'Reading your message…', and a failed one gives up with Try again (C1 Slow)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let release: (v: unknown) => void = () => undefined;
      api.handlers.push((url, method) => (url.endsWith("/chat/read") && method === "POST" ? new Promise((_, reject) => { release = reject; }) as never : undefined), reread(chatOf()));
      renderChat();
      await waitFor(() => screen.getByText("Question 1 of 3"));
      type("half sleeve");
      sendMessage();
      await act(async () => { await vi.advanceTimersByTimeAsync(3_100); });
      expect(screen.getByText("Reading your message…")).toBeInTheDocument();
      release(new ApiError("down", 503));
      await waitFor(() => expect(screen.getByText("I couldn't read that just now. Tap an answer above, or try again.")).toBeInTheDocument());
      expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("the team has no message box: it taps answers (R14, D12)", async () => {
    renderChat({ team: true, initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    expect(screen.queryByRole("textbox", { name: "Message" })).not.toBeInTheDocument();
  });
});

describe("the numbers card (A5, C5, D7)", () => {
  const saysNumbers = () => {
    type("dedh sau, 5 piece hai, packing ke saath 300 gram");
    sendMessage();
  };
  const reply = { askId: "ask-9", intent: "NUMBERS", numbers: [{ kind: "price", amount: 150, unit: null }, { kind: "stock", amount: 5, unit: "pieces" }, { kind: "weight", amount: 300, unit: "g" }], perSet: null };

  it("asks for the three numbers in one question with a hint, and never fills one in (A5, Q18)", async () => {
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => expect(screen.getByText("What's the price, how many do you have, and how heavy is it packed?")).toBeInTheDocument());
    // The boxes are open from the start: the shop is shown what to fill, not asked to open it (auto-listing ux.md step 5).
    expect(screen.getByRole("textbox", { name: "Price (₹)" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Stock" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Packed weight (g)" })).toBeInTheDocument();
    expect(screen.getByText("We only ever use the numbers you give us. Nothing here is filled in for you.")).toBeInTheDocument();
  });

  it("'dedh sau' is shown back as ₹150, 5 pieces at the shop's place and 300 g, saved in one set on All correct (A5)", async () => {
    api.handlers.push(readsAs(reply), (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["price", "stock", "weight"] }) : undefined), reread(numbersChat()));
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    saysNumbers();
    await waitFor(() => expect(screen.getByText("Check these numbers")).toBeInTheDocument());
    expect(screen.getByText("₹150")).toBeInTheDocument();
    expect(screen.getByText("In stock at Home, Kurla · 5 pieces")).toBeInTheDocument();
    expect(screen.getByText("300 g")).toBeInTheDocument();
    expect(screen.getByText("We only ever use the numbers you give us. Nothing here is filled in for you.")).toBeInTheDocument();
    expect(sets()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    // Every row is confirmed before it goes: the card asks for a Yes on each.
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(sets()).toHaveLength(0);
    expect(screen.getByText("Tap Yes on each number, or change it.")).toBeInTheDocument();
    for (const yes of screen.getAllByRole("button", { name: "Yes" })) fireEvent.click(yes);
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ setKind: "NUMBERS", numbers: { price: 150, weightGrams: 300, stock: [{ orgAddressId: "loc-1", quantity: 5 }], askId: "ask-9" } });
    expect(sets()[0].body.numbers).not.toHaveProperty("packQuantity");
  });

  it("a number the shop did not say stays an empty box, and the card says nothing was filled in (Q18)", async () => {
    api.handlers.push(readsAs({ ...reply, numbers: [{ kind: "price", amount: 150, unit: null }] }), reread(numbersChat()));
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    saysNumbers();
    await waitFor(() => screen.getByText("Check these numbers"));
    expect(screen.getByRole("textbox", { name: "Stock" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Packed weight (g)" })).toHaveValue("");
  });

  it("'₹500 for 3' asks 'the set of 3, or each?' and saves the set as price 500 with Pack of 3, never ₹167 (A5, Q16)", async () => {
    api.handlers.push(readsAs({ askId: "ask-3", intent: "NUMBERS", numbers: [{ kind: "price", amount: 500, unit: null }], perSet: { count: 3 } }), (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["price", "packQuantity"] }) : undefined), reread(numbersChat()));
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    type("₹500 for 3");
    sendMessage();
    await waitFor(() => expect(screen.getByText("₹500 for the set of 3, or ₹500 each?")).toBeInTheDocument());
    expect(screen.getByText(/About ₹167 each, as a guide only/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Yes" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    expect(sets()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /The set of 3/ }));
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body.numbers).toMatchObject({ price: 500, packQuantity: 3 });
    expect(JSON.stringify(sets()[0].body)).not.toMatch(/167/);
  });

  it("'₹500 each' saves the price for one and no Pack of (Q16)", async () => {
    api.handlers.push(readsAs({ askId: "ask-3", intent: "NUMBERS", numbers: [{ kind: "price", amount: 500, unit: null }], perSet: { count: 3 } }), (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["price"] }) : undefined), reread(numbersChat()));
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    type("₹500 for 3");
    sendMessage();
    await waitFor(() => screen.getByText("₹500 for the set of 3, or ₹500 each?"));
    fireEvent.click(screen.getByRole("button", { name: /^₹500 each/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Yes" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body.numbers).not.toHaveProperty("packQuantity");
    expect(sets()[0].body.numbers).toMatchObject({ price: 500 });
  });

  it("on a type with no 'Pack of' it offers each or Type it only, with the server's words (Q16, ux Changes after sign-off)", async () => {
    api.handlers.push(readsAs({ askId: "ask-3", intent: "NUMBERS", numbers: [{ kind: "price", amount: 500, unit: null }], perSet: { count: 3 } }), reread(numbersChat({ packOf: false })));
    renderChat({ initial: numbersChat({ packOf: false }), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    type("₹500 for 3");
    sendMessage();
    await waitFor(() => expect(screen.getByText("This kind of product has no 'Pack of'. Give the price for one, or name the set in its name.")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /The set of 3/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Type it" })).toBeInTheDocument();
  });

  it("a price far from the category's is asked again and goes when typed again to be sure (C5 Refused)", async () => {
    let tries = 0;
    api.handlers.push(
      readsAs({ intent: "NUMBERS", numbers: [{ kind: "price", amount: 90000, unit: null }], perSet: null }),
      (url, method) => {
        if (!url.endsWith("/chat/sets") || method !== "POST") return undefined;
        tries += 1;
        return tries === 1 ? { status: "unusual", field: "price", category: "Kurtas" } : saved({ facts: ["price"] });
      },
      reread(numbersChat()),
    );
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    type("90000");
    sendMessage();
    await waitFor(() => screen.getByText("Check these numbers"));
    fireEvent.click(screen.getAllByRole("button", { name: "Yes" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    await waitFor(() => expect(screen.getByText("₹90,000 is unusual for Kurtas. Type it again to be sure.")).toBeInTheDocument());
    const box = screen.getByRole("textbox", { name: "Price (₹)" });
    fireEvent.change(box, { target: { value: "9000" } });
    fireEvent.change(box, { target: { value: "90000" } });
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    await waitFor(() => expect(sets()).toHaveLength(2));
    expect(sets()[1].body.numbers).toMatchObject({ price: 90000, confirmUnusual: true });
  });

  it("typing a different, ordinary price after the warning is sent for the server to judge, not stuck (C5 Refused)", async () => {
    let tries = 0;
    api.handlers.push(
      readsAs({ intent: "NUMBERS", numbers: [{ kind: "price", amount: 90000, unit: null }], perSet: null }),
      (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? (++tries === 1 ? { status: "unusual", field: "price", category: "Kurtas" } : saved({ facts: ["price"] })) : undefined),
      reread(numbersChat()),
    );
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    type("90000");
    sendMessage();
    await waitFor(() => screen.getByText("Check these numbers"));
    fireEvent.click(screen.getAllByRole("button", { name: "Yes" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    await waitFor(() => screen.getByText(/is unusual for Kurtas/));
    fireEvent.change(screen.getByRole("textbox", { name: "Price (₹)" }), { target: { value: "900" } });
    fireEvent.click(screen.getByRole("button", { name: "All correct" }));
    await waitFor(() => expect(sets()).toHaveLength(2));
    expect(sets()[1].body.numbers).toMatchObject({ price: 900 });
    expect(sets()[1].body.numbers).not.toHaveProperty("confirmUnusual");
  });

  it("two reads that found no number ask for the price as digits and show the boxes (C5 Terminal error)", async () => {
    api.handlers.push(readsAs({ intent: "NUMBERS", numbers: [] }), reread(numbersChat()));
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    type("pata nahi");
    sendMessage();
    await waitFor(() => expect(screen.getByText("I didn't find a number. Type the price in rupees, like 899.")).toBeInTheDocument());
    type("kuch bhi");
    sendMessage();
    await waitFor(() => expect(screen.getByText("Please type the price as digits, like 899.")).toBeInTheDocument());
  });

  it("with typed answers paused the card shows three boxes at once and no reading is done (C5 Refused, A12)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["price", "stock", "weight"] }) : undefined), reread(numbersChat()));
    renderChat({ initial: numbersChat({ reading: { available: false, refusal: "SHOP_MONEY", until: null } }), locations });
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Price (₹)" })).toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Stock" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Packed weight (g)" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Price (₹)" }), { target: { value: "899" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Stock" }), { target: { value: "5" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Packed weight (g)" }), { target: { value: "300" } });
    expect(sets()).toHaveLength(0);
    expect(reads()).toHaveLength(0);
  });

  it("with more than one place the card asks where it is kept before the count (C5 Many items)", async () => {
    api.handlers.push(readsAs(reply), reread(numbersChat()));
    renderChat({ initial: numbersChat(), locations: [...locations, { id: "loc-2", name: "Godown, Bhiwandi", isActive: true }] });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    saysNumbers();
    await waitFor(() => screen.getByText("Where is it kept?"));
    fireEvent.click(screen.getByRole("button", { name: "Godown, Bhiwandi" }));
    expect(screen.getByRole("button", { name: "Godown, Bhiwandi" })).toHaveAttribute("aria-pressed", "true");
  });

  it("a stock count on a product on sale names the count the shop saw (Invariant 6)", () => {
    const seen = numbersToSend({ boxes: { price: "", mrp: "", stock: "5", weight: "" }, location: { id: "loc-1", seen: 3 }, said: null, askId: null, confirmUnusual: false });
    expect(seen).toEqual({ stock: [{ orgAddressId: "loc-1", quantity: 5, seenQuantity: 3 }] });
  });

  it("figures are read as digits, kilograms become grams, and a typo is not a number (D7)", () => {
    expect(gramsOf(0.3, "kg")).toBe(300);
    expect(gramsOf(300, "g")).toBe(300);
    expect(gramsOf(300, null)).toBe(300);
    expect(rupeesOf("₹899")).toBe(899);
    expect(rupeesOf("12.345")).toBeNull();
    expect(rupeesOf("0")).toBeNull();
    expect(rupeesOf("9o9")).toBeNull();
    expect(boxesFromRead([{ kind: "weight", amount: 1.5, unit: "kg" }]).weight).toBe("1500");
  });
});

describe("Same as… (A6, C6, D6)", () => {
  const kurta = chatOf({ questions: [fabric], product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, categoryId: "cat-1", missing: [] } });
  const products = { products: [{ id: "p-5", name: "Rayon kurta, green", categoryId: "cat-1", category: { id: "cat-1", name: "Kurtas" } }, { id: "p-6", name: "Silk saree", categoryId: "cat-2", category: { id: "cat-2", name: "Sarees" } }] };
  const wire = (preview: Record<string, unknown>) => api.handlers.push(
    (url) => (url.includes("/api/org/org-1/products?") ? products : undefined),
    (url) => (url.includes("/chat/copy-preview") ? preview : undefined),
    (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["material", "fit"] }) : undefined),
    reread(kurta),
  );

  it("offers the shop's latest in this category first, shows what would be copied and copies on Copy answers (A6)", async () => {
    wire({ from: { id: "p-5", name: "Rayon kurta, green", category: "Kurtas" }, copies: ["material", "fit"], replaces: [], lacks: [], sameCategory: true });
    renderChat({ initial: kurta });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Same as…" }));
    await waitFor(() => expect(screen.getByText("Your latest Kurtas: Rayon kurta, green")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Your latest Kurtas: Rayon kurta, green" }));
    await waitFor(() => expect(screen.getByText("Copy these 2 answers from Rayon kurta, green?")).toBeInTheDocument());
    expect(sets()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Copy answers" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ setKind: "COPY", fromProductId: "p-5", keys: ["material", "fit"] });
    expect(sets()[0].body).not.toHaveProperty("answers");
    await waitFor(() => expect(screen.getByText("Copied 2 answers from Rayon kurta, green.")).toBeInTheDocument());
  });

  it("says what the picked product lacks and what would be replaced before copying (C6 Partial, Refused)", async () => {
    wire({ from: { id: "p-5", name: "Rayon kurta, green", category: "Kurtas" }, copies: ["material"], replaces: ["material"], lacks: ["fit"], sameCategory: true });
    renderChat({ initial: kurta });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Same as…" }));
    await waitFor(() => screen.getByRole("button", { name: /Your latest Kurtas/ }));
    fireEvent.click(screen.getByRole("button", { name: /Your latest Kurtas/ }));
    await waitFor(() => expect(screen.getByText(/It doesn't have/)).toBeInTheDocument());
    expect(screen.getByText(/This replaces 1 answers you gave: fabric\./)).toBeInTheDocument();
  });

  it("a product of another kind copies only what fits, and with none fitting there is nothing to copy (C6 Terminal error)", async () => {
    wire({ from: { id: "p-6", name: "Silk saree", category: "Sarees" }, copies: [], replaces: [], lacks: [], sameCategory: false });
    renderChat({ initial: kurta });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Same as…" }));
    await waitFor(() => screen.getByRole("button", { name: "Silk saree" }));
    fireEvent.click(screen.getByRole("button", { name: "Silk saree" }));
    await waitFor(() => expect(screen.getByText("None of Silk saree's answers fit a Sarees.")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Copy answers" })).not.toBeInTheDocument();
  });

  it("with no other product in the category it says so and still searches (C6 Empty)", async () => {
    api.handlers.push((url) => (url.includes("/api/org/org-1/products?") ? { products: [] } : undefined), reread(kurta));
    renderChat({ initial: kurta });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Same as…" }));
    await waitFor(() => expect(screen.getByText("No other Kurtas yet. Answer these here.")).toBeInTheDocument());
    expect(screen.getByRole("searchbox", { name: "Search your products" })).toBeInTheDocument();
  });

  it("a copy that failed says so and offers Try again (C6 Retryable error)", async () => {
    api.handlers.push(
      (url) => (url.includes("/api/org/org-1/products?") ? products : undefined),
      (url) => (url.includes("/chat/copy-preview") ? { from: { id: "p-5", name: "Rayon kurta, green", category: "Kurtas" }, copies: ["material"], replaces: [], lacks: [], sameCategory: true } : undefined),
      (url, method) => (url.endsWith("/chat/sets") && method === "POST" ? new ApiError("down", 503) : undefined),
      reread(kurta),
    );
    renderChat({ initial: kurta });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Same as…" }));
    await waitFor(() => screen.getByRole("button", { name: /Your latest Kurtas/ }));
    fireEvent.click(screen.getByRole("button", { name: /Your latest Kurtas/ }));
    await waitFor(() => screen.getByRole("button", { name: "Copy answers" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy answers" }));
    await waitFor(() => expect(screen.getByText("Couldn't copy just now. Try again.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("is offered under the type's questions only, not under Bhendi-Bazaar.Com's required ones (R7)", async () => {
    renderChat({ initial: chatOf({ questions: [fit] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    expect(screen.queryByRole("button", { name: "Same as…" })).not.toBeInTheDocument();
  });
});

describe("ready and the marketplaces (A8, C7, C8)", () => {
  const ready = (over: Partial<ChatDTO> = {}) => chatOf({ questions: [], ready: true, messages: [msg({ id: "m1", sentence: CHAT_SENTENCE.OPENED_EXISTING })], ...over });

  it("with the minimum met the chat says the product is ready and offers Put on sale (A8)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/put-on-sale") && method === "POST" ? { status: "onSale", product: { id: "p-1", slug: "x", name: "Rayon kurta", price: 49900, thumbnail: "", version: 3, stock: 5 } } : undefined), reread(chatOf({ questions: [], product: { id: "p-1", name: "Rayon kurta", version: 3, onSale: true, missing: [] } })));
    renderChat({ initial: ready() });
    await waitFor(() => expect(screen.getByText("That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready.")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" }));
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith("/put-on-sale"))).toBe(true));
    expect(api.calls.find((c) => c.url.endsWith("/put-on-sale"))?.body).toEqual({ seenVersion: 2 });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" })).not.toBeInTheDocument());
  });

  const place = (over: Record<string, unknown> = {}) => ({ channel: "amazon", label: "Amazon", state: "ready", needs: [], moreNeeds: 0, status: null, ...over });
  const placesOf = (marketplaces: unknown[], feeds: unknown[] = []) => (url: string, method: string) =>
    method === "GET" && url.endsWith("/sell-places") ? { productId: "p-1", marked: 0, marketplaces, feeds } : undefined;
  const sold = (url: string, method: string) => (url.endsWith("/put-on-sale") && method === "POST" ? { status: "onSale", product: { id: "p-1", slug: "x", name: "Rayon kurta", price: 49900, thumbnail: "", version: 3, stock: 5 } } : undefined);

  it("the ready card shows the photo, name, price and stock, with Preview (A1, P1)", async () => {
    api.handlers.push(placesOf([]));
    renderChat({ initial: ready({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, missing: [], thumbnail: "https://cdn.example.com/1.jpg", price: 49900, stock: [{ orgAddressId: "l", quantity: 5 }] } }) });
    await waitFor(() => expect(screen.getByText("₹499 · 5 in stock")).toBeInTheDocument());
    expect(screen.getByText("Ready to put on sale")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview" })).toBeInTheDocument();
  });

  it("zero stock says it shows as out of stock (P1 Partial)", async () => {
    api.handlers.push(placesOf([]));
    renderChat({ initial: ready({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, missing: [], price: 49900, stock: [] } }) });
    await waitFor(() => expect(screen.getByText("₹499 · 0 in stock — shows as out of stock")).toBeInTheDocument());
  });

  it("a ready Amazon is ticked, named on the button, and sent with Put on sale (A1, A5, P5)", async () => {
    api.handlers.push(placesOf([place()]), sold, reread(chatOf({ questions: [], product: { id: "p-1", name: "Rayon kurta", version: 3, onSale: true, missing: [] } })));
    renderChat({ initial: ready() });
    const button = await screen.findByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com and Amazon" });
    fireEvent.click(button);
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith("/put-on-sale"))).toBe(true));
    expect(api.calls.find((c) => c.url.endsWith("/put-on-sale"))?.body).toEqual({ seenVersion: 2, channels: ["amazon"] });
  });

  it("a marketplace that needs facts is not ticked and not sent (A3)", async () => {
    api.handlers.push(placesOf([place({ state: "needs", needs: ["a barcode"] })]), sold, reread(chatOf({ questions: [], product: { id: "p-1", name: "Rayon kurta", version: 3, onSale: true, missing: [] } })));
    renderChat({ initial: ready() });
    await waitFor(() => api.calls.some((c) => c.url.endsWith("/sell-places")));
    fireEvent.click(await screen.findByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" }));
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith("/put-on-sale"))).toBe(true));
    expect(api.calls.find((c) => c.url.endsWith("/put-on-sale"))?.body).toEqual({ seenVersion: 2 });
  });

  it("Q1-C1: from lg the preview stands beside the chat with the buyer's view and where it will sell; below lg there is none", async () => {
    api.handlers.push(placesOf([place()]));
    const { unmount } = renderChat({ initial: ready({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, missing: [], description: "Soft rayon", price: 49900, thumbnail: null } }) });
    await screen.findByText(/Put on sale/);
    expect(screen.queryByRole("complementary", { name: "This product" })).toBeNull();
    unmount();
    wide.desktop = true;
    renderChat({ initial: ready({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, missing: [], description: "Soft rayon", price: 49900, thumbnail: null } }) });
    const panel = await screen.findByRole("complementary", { name: "This product" });
    expect(within(panel).getByText("As buyers will see it")).toBeInTheDocument();
    expect(within(panel).getByText("Soft rayon")).toBeInTheDocument();
    expect(await within(panel).findByRole("checkbox", { name: /Amazon/ })).toBeChecked();
    expect(within(panel).queryByRole("button", { name: /^Put on sale/ })).toBeNull();
  });

  it("Q1-C2: from lg a product on sale shows its saved places beside the chat, read-only", async () => {
    wide.desktop = true;
    api.handlers.push(placesOf([place()]));
    renderChat({ initial: chatOf({ questions: [], product: { id: "p-1", name: "Rayon kurta", version: 3, onSale: true, missing: [], price: 49900, thumbnail: null } }) });
    const panel = await screen.findByRole("complementary", { name: "This product" });
    expect(await within(panel).findByText("Amazon")).toBeInTheDocument();
    expect(within(panel).queryByRole("checkbox")).toBeNull();
  });

  it("when Preview is tapped the form opens on Review with the preview up (A2, R6)", async () => {
    api.handlers.push(placesOf([]));
    renderChat({ initial: ready() });
    fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products/p-1/edit?step=review&preview=1");
  });

  it("the ready line is in the chat's language (A7)", async () => {
    renderChat({ initial: ready({ language: "UR" }) });
    await waitFor(() => expect(screen.getByText(/آپ کا پروڈکٹ تیار ہے/)).toBeInTheDocument());
  });

  it("things we wrote that were never checked are said under it and never stop it (C7 Partial)", async () => {
    renderChat({ initial: ready({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, marked: 2, missing: [] } }) });
    await waitFor(() => expect(screen.getByText("2 things we wrote for you haven't been checked.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" })).toBeInTheDocument();
  });

  it("a Put on sale that failed says the draft is saved and offers Try again (C7 Retryable error)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/put-on-sale") && method === "POST" ? new ApiError("down", 503) : undefined), reread(ready()));
    renderChat({ initial: ready() });
    await waitFor(() => screen.getByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" }));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" }));
    await waitFor(() => expect(screen.getByText("Couldn't put it on sale just now. Your draft is saved. Try again.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("something the product still lacks turns the message back into the question it needs (C7 Stale)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/put-on-sale") && method === "POST" ? { status: "missing", missing: ["stock"] } : undefined), reread(numbersChat()));
    const view = renderChat({ initial: ready() });
    await waitFor(() => screen.getByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" }));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" })).not.toBeInTheDocument());
    expect(screen.getByText("What's the price, how many do you have, and how heavy is it packed?")).toBeInTheDocument();
    view.unmount();
  });

  it("marketplace questions follow after the ready line as optional, never before Bhendi-Bazaar.Com's own (R9, A2)", async () => {
    renderChat({ initial: ready({ questions: [fit, amazonBarcode], ready: false }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    expect(screen.queryByText("For the marketplaces")).not.toBeInTheDocument();
    expect(screen.queryByText(/Optional: Amazon/)).not.toBeInTheDocument();
  });

  it("on a draft: 'Optional: Amazon also asks for brand…', Answer now opens the card and saving says it will be ticked (C8, Q13)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["brand"] }) : undefined), reread(ready({ questions: [] })));
    renderChat({ initial: ready({ questions: [amazonBarcode] }) });
    await waitFor(() => expect(screen.getByText("Optional: Amazon also asks for brand. Answer now, or any time later.")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Answer now" }));
    expect(screen.getByText("For the marketplaces")).toBeInTheDocument();
    expect(screen.getByText("asked by Amazon")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "No brand" }));
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ answers: { brand: "no brand" } });
    expect(sets()[0].body).not.toHaveProperty("sendTo");
    await waitFor(() => expect(screen.getByText("Saved. Amazon will be ticked when you put it on sale.")).toBeInTheDocument());
  });

  it("Later keeps the offer out of the way (C8 First use)", async () => {
    renderChat({ initial: ready({ questions: [amazonBarcode] }) });
    await waitFor(() => screen.getByRole("button", { name: "Later" }));
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.queryByRole("button", { name: "Answer now" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Optional: Amazon/)).not.toBeInTheDocument();
  });

  const onSaleChat = () => chatOf({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: true, missing: [] }, questions: [amazonBarcode] });
  const readyAmazon = placesOf([place()]);
  const refusalOf = (issues: Array<{ message: string; fact: string | null }>) => (url: string, method: string) =>
    method === "GET" && url.includes("/sell-places/refusal") ? { refusal: issues.length ? { channel: "amazon", label: "Amazon", issues } : null } : undefined;

  it("A9: on a product on sale Save and send to Amazon sends the set with sendTo and says it is sending (C8 Success)", async () => {
    const onSale = onSaleChat();
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? { ...saved({ facts: ["brand"] }), sent: { productId: "p-1", kept: ["amazon"], dropped: [] }, sendFailed: false } : undefined), readyAmazon, refusalOf([]), reread({ ...onSale, questions: [] }));
    renderChat({ initial: onSale });
    await waitFor(() => expect(screen.getByText("It's on sale on Bhendi-Bazaar.Com. To sell it on Amazon too, it needs 1 more answers. It stays on sale here whatever you choose.")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Ready for Amazon once saved.")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "No brand" }));
    expect(screen.queryByRole("button", { name: "Save answers" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save and send to Amazon" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).toMatchObject({ answers: { brand: "no brand" }, sendTo: "amazon" });
    await waitFor(() => expect(screen.getByText("Saved. Sending to Amazon — any problem shows on this product.")).toBeInTheDocument());
    expect(screen.queryByText(/gets these when sending to marketplaces arrives/)).not.toBeInTheDocument();
  });

  it("A9: a send that could not be queued says it couldn't be reached and that the answers are saved (C8 Retryable error)", async () => {
    const onSale = onSaleChat();
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? { ...saved({ facts: ["brand"] }), sent: null, sendFailed: true } : undefined), readyAmazon, reread({ ...onSale, questions: [] }));
    renderChat({ initial: onSale });
    await waitFor(() => screen.getByText("Ready for Amazon once saved."));
    fireEvent.click(screen.getByRole("button", { name: "No brand" }));
    fireEvent.click(screen.getByRole("button", { name: "Save and send to Amazon" }));
    await waitFor(() => expect(screen.getByText("Saved. Amazon couldn't be reached — we'll try again.")).toBeInTheDocument());
  });

  it("A12: the refusal is read only after a send, and its reason opens the card on that fact, or the listing screen when it has none (D6)", async () => {
    const onSale = onSaleChat();
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? { ...saved({ facts: ["brand"] }), sent: { productId: "p-1", kept: ["amazon"], dropped: [] }, sendFailed: false } : undefined), readyAmazon, refusalOf([{ message: "Brand is needed.", fact: "brand" }, { message: "The barcode isn't valid.", fact: null }]), reread(onSale));
    renderChat({ initial: onSale });
    await waitFor(() => screen.getByText("Ready for Amazon once saved."));
    expect(api.calls.some((c) => c.url.includes("/sell-places/refusal"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "No brand" }));
    fireEvent.click(screen.getByRole("button", { name: "Save and send to Amazon" }));
    await waitFor(() => expect(screen.getByText("Amazon turned it down: Brand is needed.")).toBeInTheDocument());
    expect(api.calls.filter((c) => c.url.includes("/sell-places/refusal"))).toHaveLength(1);
    expect(api.calls.find((c) => c.url.includes("/sell-places/refusal"))?.url).toContain("channel=amazon");
    expect(screen.getByRole("button", { name: "Answer" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open its listing" })).toHaveAttribute("href", "/org/org-1/products/p-1/listings/amazon");
  });

  it("A12: a marketplace the server dropped at the send was never started, so its refusal is not read and nothing says it is sending", async () => {
    const onSale = onSaleChat();
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? { ...saved({ facts: ["brand"] }), sent: { productId: "p-1", kept: [], dropped: [{ channel: "amazon", reason: "reconnect" }] }, sendFailed: false } : undefined), readyAmazon, refusalOf([{ message: "Brand is needed.", fact: "brand" }]), reread({ ...onSale, questions: [] }));
    renderChat({ initial: onSale });
    await waitFor(() => screen.getByText("Ready for Amazon once saved."));
    fireEvent.click(screen.getByRole("button", { name: "No brand" }));
    fireEvent.click(screen.getByRole("button", { name: "Save and send to Amazon" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("Ready for Amazon once saved.")).toBeNull());
    expect(api.calls.some((c) => c.url.includes("/sell-places/refusal"))).toBe(false);
    expect(screen.queryByText(/Sending to Amazon/)).not.toBeInTheDocument();
  });

  it("on a draft the card says Save answers and sends nothing (C8, Q13)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["brand"] }) : undefined));
    renderChat({ initial: ready({ questions: [amazonBarcode] }) });
    await waitFor(() => screen.getByRole("button", { name: "Answer now" }));
    fireEvent.click(screen.getByRole("button", { name: "Answer now" }));
    fireEvent.click(screen.getByRole("button", { name: "No brand" }));
    expect(screen.queryByRole("button", { name: /Save and send/ })).not.toBeInTheDocument();
  });

  it("a marketplace that cannot be made from here is saved without a send (Q7)", async () => {
    const onSale = onSaleChat();
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["brand"] }) : undefined), placesOf([place({ state: "made_in_hub" })]), reread({ ...onSale, questions: [] }));
    renderChat({ initial: onSale });
    await waitFor(() => screen.getByText("For the marketplaces"));
    fireEvent.click(screen.getByRole("button", { name: "No brand" }));
    expect(screen.queryByRole("button", { name: /Save and send to/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => expect(sets()).toHaveLength(1));
    expect(sets()[0].body).not.toHaveProperty("sendTo");
  });

  it("a product with the minimum met but a required question open is asked it first and is not called ready (A2, A8)", async () => {
    renderChat({ initial: ready({ questions: [fit], ready: true }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    expect(screen.queryByText("That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" })).not.toBeInTheDocument();
  });

  it("without the Channels plan on a product on sale no marketplace question opens either (C8 Refused)", async () => {
    const { ShopPlanProvider } = await import("@/components/subscriptions/plan-context");
    const { ALL_ON } = await import("@server/subscriptions/feature-access.types");
    render(
      <ShopPlanProvider shop="Aamir" features={{ ...ALL_ON, channels: false }}>
        <ChatScreen orgId="org-1" orgCode="ORG" categories={categories} productId="p-1" team={false} initial={chatOf({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: true, missing: [] }, questions: [amazonBarcode] })} summary={summary} />
      </ShopPlanProvider>,
    );
    await waitFor(() => expect(screen.getByText("Selling on marketplaces needs the Channels plan.")).toBeInTheDocument());
    expect(screen.queryByText("asked by Amazon")).not.toBeInTheDocument();
  });

  it("without the Channels plan it says selling on marketplaces needs it and opens no questions (C8 Refused)", async () => {
    const { ShopPlanProvider } = await import("@/components/subscriptions/plan-context");
    const { ALL_ON } = await import("@server/subscriptions/feature-access.types");
    render(
      <ShopPlanProvider shop="Aamir" features={{ ...ALL_ON, channels: false }}>
        <ChatScreen orgId="org-1" orgCode="ORG" categories={categories} productId="p-1" team={false} initial={ready({ questions: [amazonBarcode] })} summary={summary} />
      </ShopPlanProvider>,
    );
    await waitFor(() => expect(screen.getByText("Selling on marketplaces needs the Channels plan.")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Answer now" })).not.toBeInTheDocument();
  });
});

describe("removing a draft takes its chat too (A14, R16)", () => {
  it("the remove sheet says 'Its chat goes too.' (ux Row and remove)", () => {
    render(<RemoveDraftSheet open onOpenChange={() => undefined} onRemove={() => undefined} busy={false} error={null} refused={null} />);
    expect(screen.getByText(/Its chat goes too\./)).toBeInTheDocument();
  });
});

describe("the small gaps the reviews left open (listing-chat)", () => {
  it("G-CHAT-2: a retry after a failed read carries the same message key, a new message a new one, so the words are recorded once", async () => {
    let fail = true;
    api.handlers.push((url, method) => (url.endsWith("/chat/read") && method === "POST" ? (fail ? new ApiError("down", 503) : { askId: "x", language: "EN", replayed: false, intent: "OFF_TOPIC" }) : undefined), reread(chatOf()));
    renderChat();
    await waitFor(() => screen.getByText("Question 1 of 3"));
    type("half sleeve");
    sendMessage();
    await waitFor(() => screen.getByRole("button", { name: "Try again" }));
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(reads()).toHaveLength(2));
    expect(reads()[1].body.messageKey).toBe(reads()[0].body.messageKey);
    expect(reads()[1].body.askId).not.toBe(reads()[0].body.askId);
    type("half sleeve");
    sendMessage();
    await waitFor(() => expect(reads()).toHaveLength(3));
    expect(reads()[2].body.messageKey).not.toBe(reads()[0].body.messageKey);
  });

  it("G-CHAT-3: numbers typed while the name card is open are kept for the numbers card, and the shop is told", async () => {
    const chat = chatOf({ questions: [minimum(SALE_ITEM.NAME), minimum(SALE_ITEM.PRICE)], product: { id: "p-1", name: null, version: 2, onSale: false, categoryId: "cat-1", stock: [], missing: ["name", "price"] } as never });
    api.handlers.push(readsAs({ intent: "NUMBERS", numbers: [{ kind: "price", amount: 150, unit: null }], perSet: null }), reread(chat));
    renderChat({ initial: chat, locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    type("dedh sau");
    sendMessage();
    await waitFor(() => expect(screen.getByText("Got those numbers. I'll show them for you to check after this question.")).toBeInTheDocument());
  });

  it("G-CHAT-5a: 'Reading your answer…' shows on the numbers card at once, not after 3 seconds (C5 Loading)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/read") && method === "POST" ? new Promise(() => undefined) as never : undefined), reread(numbersChat()));
    renderChat({ initial: numbersChat(), locations });
    await waitFor(() => screen.getByRole("textbox", { name: "Message" }));
    type("dedh sau");
    sendMessage();
    await waitFor(() => expect(screen.getByText("Reading your answer…")).toBeInTheDocument());
  });

  it("G-CHAT-5b: the team on a shop with no active pickup address is told why stock cannot be saved", async () => {
    renderChat({ team: true, initial: numbersChat({ reading: { available: true, refusal: null, until: null } }), locations: [] });
    await waitFor(() => screen.getByRole("textbox", { name: "Stock" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Stock" }), { target: { value: "5" } });
    expect(screen.getByText("This shop has no active pickup address yet, so stock can't be saved. The shop adds one first.")).toBeInTheDocument();
  });

  it("G-CHAT-5c: a typed answer for a marketplace question while that card is hidden says where it was kept", async () => {
    api.handlers.push(readsAs({ askId: "a-1", intent: "ANSWER", fact: { key: "brand", label: "Brand" }, answers: [{ key: "no brand", label: "No brand" }] }), reread(chatOf({ questions: [fit, amazonBarcode] })));
    renderChat({ initial: chatOf({ questions: [fit, amazonBarcode] }) });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    type("no brand");
    sendMessage();
    await waitFor(() => screen.getByText("Brand: No brand?"));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(screen.getByText("Kept for the marketplaces' card: Brand: No brand.")).toBeInTheDocument());
  });

  it("G-CHAT-5d: the 'Saved. Amazon …' line goes once the shop starts on the next answer", async () => {
    const colour = { ...choice("colour", "Colour", ["Red", "Blue"], QUESTION_SECTION.MARKETPLACE), askedBy: ["amazon"] } as ChatQuestion;
    const readyChat = (questions: ChatQuestion[]) => chatOf({ questions, ready: true });
    api.handlers.push((url, method) => (url.endsWith("/chat/sets") && method === "POST" ? saved({ facts: ["brand"] }) : undefined), reread(readyChat([colour])));
    renderChat({ initial: readyChat([amazonBarcode, colour]) });
    await waitFor(() => screen.getByRole("button", { name: "Answer now" }));
    fireEvent.click(screen.getByRole("button", { name: "Answer now" }));
    fireEvent.click(screen.getByRole("button", { name: "No brand" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip ›" }));
    fireEvent.click(screen.getByRole("button", { name: "Save answers" }));
    await waitFor(() => screen.getByText("Saved. Amazon will be ticked when you put it on sale."));
    fireEvent.click(await screen.findByRole("button", { name: "Red" }));
    await waitFor(() => expect(screen.queryByText("Saved. Amazon will be ticked when you put it on sale.")).not.toBeInTheDocument());
  });

  it("G-CHAT-4: Same as… also asks for this category's own products, ten at a time, so the latest of the kind is found", async () => {
    const kurta = chatOf({ questions: [fabric], product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, categoryId: "cat-1", missing: [] } });
    api.handlers.push(
      (url) => (url.includes("/api/org/org-1/products?") ? (url.includes("category=cat-1") ? { products: [{ id: "p-5", name: "Old kurta", categoryId: "cat-1", category: { id: "cat-1", name: "Kurtas" } }] } : { products: [] }) : undefined),
      reread(kurta),
    );
    renderChat({ initial: kurta });
    await waitFor(() => screen.getByText("Question 1 of 1"));
    fireEvent.click(screen.getByRole("button", { name: "Same as…" }));
    await waitFor(() => expect(screen.getByText("Your latest Kurtas: Old kurta")).toBeInTheDocument());
    const asked = api.calls.filter((c) => c.url.includes("/api/org/org-1/products?"));
    expect(asked.map((c) => c.url).some((u) => u.includes("category=cat-1") && u.includes("limit=10"))).toBe(true);
    expect(asked.every((u) => u.url.includes("limit=10"))).toBe(true);
  });
});

describe("sale-preview gaps in the chat (U6 review)", () => {
  const onSaleChat = () => chatOf({ product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: true, missing: [] }, questions: [amazonBarcode] });
  const place = (over: Record<string, unknown> = {}) => ({ channel: "amazon", label: "Amazon", state: "ready", needs: [], moreNeeds: 0, status: null, ...over });
  const places = (marketplaces: unknown[]) => (url: string, method: string) => (method === "GET" && /\/sell-places$/.test(url) ? { productId: "p-1", marked: 0, marketplaces, feeds: [] } : undefined);

  it("G-SP-6: a product on sale whose marketplace turned it down shows the refusal card on opening, with no send first", async () => {
    api.handlers.push(
      places([place({ state: "ready", status: { status: "attention", waiting: 0, issues: 1, at: null, nextCheckAt: null } })]),
      (url, method) => (method === "GET" && url.includes("/sell-places/refusal") ? { refusal: { channel: "amazon", label: "Amazon", issues: [{ message: "Brand is needed.", fact: "brand" }] } } : undefined),
    );
    renderChat({ initial: onSaleChat() });
    await waitFor(() => expect(screen.getByText("Amazon turned it down: Brand is needed.")).toBeInTheDocument());
    expect(sets()).toHaveLength(0);
  });

  it("G-SP-4: when the places cannot be read the card says nothing will go to a marketplace yet", async () => {
    api.handlers.push((url, method) => (method === "GET" && /\/sell-places$/.test(url) ? new ApiError("down", 503) : undefined));
    renderChat({ initial: onSaleChat() });
    await waitFor(() => expect(screen.getByText("These save here. We can't check where to send them just now, so nothing goes to a marketplace yet.")).toBeInTheDocument());
  });
});
