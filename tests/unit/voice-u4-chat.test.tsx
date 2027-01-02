/**
 * voice-input U4 in the chat: the microphone in the message box and in a card's Other box (A1), the words sent as typed ones
 * (A4, D6), the chat's own refusal (A11), the blocked-microphone sheet (A8) and no voice for the team (D6). The microphone,
 * MediaRecorder, IndexedDB and every route are stubbed. Each test name carries the acceptance id it closes.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_AUTHOR, CHAT_LANGUAGE, CHAT_MESSAGE_KIND, CHAT_SENTENCE, type ChatDTO, type ChatMessageDTO } from "@server/listing/chat/chat.types";
import { QUESTION_SECTION, type ChatQuestion } from "@server/listing/listing-questions.types";
import { blocked, installMicrophone, microphone } from "../helpers/fake-microphone";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, useParams: () => ({ orgId: "org-1" }), usePathname: () => "/org/org-1/products/p-1/chat" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => "user-1" }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({ ...(await actual<object>()), useIsTabletUp: () => true }));

const voice = vi.hoisted(() => ({
  creates: [] as Array<{ team: boolean; input: Record<string, unknown> }>,
  words: { delivered: true, text: "machine wash cold, no bleach", numbers: [{ kind: "price", amount: "150", unit: null, perSet: null }], partial: false, contactHeard: false } as Record<string, unknown>,
}));
vi.mock("@/components/listing/voice/voiceApiClient", () => ({
  voiceApiClient: {
    create: vi.fn(async (_o: string, _p: string, input: Record<string, unknown>, team: boolean) => {
      voice.creates.push({ team, input });
      return { noteId: "n1", uploadUrl: "https://private.example/put", contentType: "audio/webm", expiresInSeconds: 600, maxBytes: 3_000_000 };
    }),
    upload: vi.fn(async () => undefined),
    uploaded: vi.fn(async () => ({ id: "n1", box: "CHAT", factKey: null, state: "QUEUED", failure: null })),
    state: vi.fn(async () => ({ id: "n1", box: "CHAT", factKey: null, state: "DONE", failure: null })),
    delivered: vi.fn(async () => voice.words),
    undelivered: vi.fn(async () => []),
  },
}));

const api = vi.hoisted(() => ({ calls: [] as Array<{ url: string; method: string; body?: Record<string, unknown> }>, handlers: [] as Array<(url: string, method: string, body: unknown) => unknown | undefined> }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<object>()),
  apiRequest: async (url: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? "GET";
    api.calls.push({ url, method, body: init.body as Record<string, unknown> });
    for (const handler of api.handlers) {
      const out = handler(url, method, init.body);
      if (out === undefined) continue;
      if (out instanceof Error) throw out;
      return out;
    }
    throw new Error(`Unexpected request ${method} ${url}`);
  },
}));
vi.mock("@/lib/offline/draft-store", async (original) => {
  const real = await original<typeof import("@/lib/offline/draft-store")>();
  const picks = real.memoryChatBackend();
  const sets = real.memoryChatBackend();
  const notes = real.memoryVoiceBackend();
  return { ...real, browserPicksBackend: () => picks, browserSetsBackend: () => sets, browserVoiceBackend: () => notes };
});
Element.prototype.scrollIntoView = vi.fn();

const { ChatScreen } = await import("@/components/listing/chat/ChatScreen");
const { VOICE_COPY } = await import("@/components/listing/voice/voice-copy");
const { READ_COPY } = await import("@/components/listing/chat/chat-copy");

const msg = (over: Partial<ChatMessageDTO> & { id: string }): ChatMessageDTO => ({
  createdAt: "2026-12-20T10:00:00.000Z", author: { kind: CHAT_AUTHOR.CHAT, name: null, mine: false },
  kind: CHAT_MESSAGE_KIND.CHAT_SENTENCE, text: null, sentence: null, facts: [], setKind: null, ...over,
});
const care = { key: "careInstructions", label: "Wash care", answer: "choice", unit: null, options: [{ key: "hand", label: "Hand wash" }, { key: "machine", label: "Machine wash" }], askedBy: ["store"], step: "details", section: QUESTION_SECTION.TYPE } as unknown as ChatQuestion;
const chatOf = (over: Partial<ChatDTO> = {}): ChatDTO => ({
  chatId: "c-1", language: CHAT_LANGUAGE.EN,
  product: { id: "p-1", name: "Rayon kurta", version: 2, onSale: false, missing: [] },
  messages: [msg({ id: "m1", sentence: CHAT_SENTENCE.OPENED_EXISTING })],
  hasMore: false, questions: [care], noType: false, packOf: false, ready: false,
  reading: { available: true, refusal: null, until: null }, ...over,
});
const renderChat = (over: Partial<Parameters<typeof ChatScreen>[0]> = {}) =>
  render(<ChatScreen orgId="org-1" orgCode="ORG" categories={[]} productId="p-1" team={false} initial={chatOf()} summary={{ name: "Rayon kurta", thumbnail: null, price: 49900, archived: false }} {...over} />);
const reads = () => api.calls.filter((c) => c.url.endsWith("/chat/read"));
const mics = () => screen.queryAllByRole("button", { name: VOICE_COPY.speak });

const speak = async (mic: HTMLElement) => {
  await act(async () => void fireEvent.click(mic));
  const recorder = await screen.findByTestId("voice-recorder");
  await act(async () => void fireEvent.click(within(recorder).getByRole("button", { name: VOICE_COPY.send })));
};

beforeEach(() => {
  api.calls.length = 0;
  api.handlers.length = 0;
  voice.creates.length = 0;
  voice.words = { delivered: true, text: "machine wash cold, no bleach", numbers: [{ kind: "price", amount: "150", unit: null, perSet: null }], partial: false, contactHeard: false };
  installMicrophone();
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  api.handlers.push((url, method) => (method === "GET" && /\/chat$/.test(url) ? chatOf() : undefined));
});
afterEach(() => vi.unstubAllGlobals());

describe("the microphone in the chat's message box (A1)", () => {
  it("sits in the message box, with the signed-off label (A1)", async () => {
    renderChat();
    await screen.findByRole("textbox", { name: "Message" });
    expect(within(screen.getByRole("textbox", { name: "Message" }).closest("form") as HTMLElement).getByRole("button", { name: VOICE_COPY.speak })).toBeInTheDocument();
  });

  it("a spoken note is a CHAT note, and its words land in the message box to correct, nothing sent yet (A1, D6)", async () => {
    renderChat();
    await screen.findByRole("textbox", { name: "Message" });
    await speak(mics()[0]);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("machine wash cold, no bleach"));
    expect(voice.creates[0].input.box).toBe("CHAT");
    expect(reads()).toHaveLength(0);
  });

  it("words land after what was typed, on a new line (Q7)", async () => {
    renderChat();
    const box = await screen.findByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "kurta" } });
    await speak(mics()[0]);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("kurta\nmachine wash cold, no bleach"));
  });

  it("sent, the words are the shop's message read like typed ones: the same text goes to the read, numbers included (A4, D6)", async () => {
    api.handlers.push((url, method) => (url.endsWith("/chat/read") && method === "POST" ? { askId: "x", language: "EN", replayed: false, intent: "NUMBERS", numbers: [{ kind: "price", amount: 150, unit: null }] } : undefined));
    renderChat();
    await screen.findByRole("textbox", { name: "Message" });
    await speak(mics()[0]);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("machine wash cold, no bleach"));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(reads()).toHaveLength(1));
    expect(reads()[0].body?.text).toBe("machine wash cold, no bleach");
    // The numbers card, not the chat's box, takes what was heard: a number is never filled in for the shop (programme Q18).
    expect(await screen.findByText("Check these numbers")).toBeInTheDocument();
  });

  it("while recording, the pop-over covers the chat, so nothing is sent from the box underneath (Q19)", async () => {
    renderChat();
    await screen.findByRole("textbox", { name: "Message" });
    await act(async () => void fireEvent.click(mics()[0]));
    await screen.findByTestId("voice-recorder");
    expect(screen.getByRole("dialog", { name: VOICE_COPY.recordingTitle })).toBeInTheDocument();
    expect(reads()).toHaveLength(0);
  });

  it("past 2,000 characters Send says to shorten first (Q12)", async () => {
    renderChat();
    const box = await screen.findByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "a".repeat(2_001) } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(VOICE_COPY.shorten)).toBeInTheDocument();
    expect(reads()).toHaveLength(0);
  });
});

describe("the chat says why it cannot hear a note, in its own words (A11, Q8)", () => {
  it("paused: the chat's line, then that typing still works; no recorder opens", async () => {
    renderChat({ initial: chatOf({ reading: { available: false, refusal: "CEILING" as never, until: null } }) });
    await screen.findByRole("textbox", { name: "Message" });
    fireEvent.click(mics()[0]);
    expect(await screen.findByText(`${READ_COPY.paused} ${VOICE_COPY.stillTyping}`)).toBeInTheDocument();
    expect(screen.queryByTestId("voice-recorder")).toBeNull();
  });

  it("feature off: the other line the chat uses", async () => {
    renderChat({ initial: chatOf({ reading: { available: false, refusal: "FEATURE_OFF" as never, until: null } }) });
    await screen.findByRole("textbox", { name: "Message" });
    fireEvent.click(mics()[0]);
    expect(await screen.findByText(`${READ_COPY.off} ${VOICE_COPY.stillTyping}`)).toBeInTheDocument();
  });
});

describe("the team has no voice in the chat (D6, R14)", () => {
  it("shows no microphone: the team's chat has no message box", async () => {
    renderChat({ team: true });
    await screen.findByRole("heading", { name: "Rayon kurta", level: 1 });
    expect(mics()).toHaveLength(0);
  });
});

describe("a question card's Other box (A1, journey 3)", () => {
  const open = async () => {
    renderChat();
    await screen.findByRole("textbox", { name: "Message" });
    // The detail questions wait behind "Add more details" (auto-listing).
    fireEvent.click(await screen.findByRole("button", { name: "Add more details" }));
    fireEvent.click(await screen.findByRole("button", { name: "Other" }));
  };

  it("has a microphone, a note for that question, and the words land in the box (A1)", async () => {
    await open();
    const box = screen.getByRole("textbox", { name: "Type your answer" });
    const cardMic = within(box.closest("div.space-y-2") as HTMLElement).getByRole("button", { name: VOICE_COPY.speak });
    await speak(cardMic);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Type your answer" })).toHaveValue("machine wash cold, no bleach"));
    expect(voice.creates[0].input).toMatchObject({ box: "ANSWER", factKey: "careInstructions" });
  });

  it("'Use this answer' reads the words as the answer and shows it back, as typed (A4)", async () => {
    api.handlers.push((url, method) =>
      url.endsWith("/chat/read") && method === "POST"
        ? { askId: "x", language: "EN", replayed: false, intent: "ANSWER", fact: { key: "careInstructions", label: "Wash care" }, answers: [{ key: "machine", label: "Machine wash" }] }
        : undefined,
    );
    await open();
    const box = screen.getByRole("textbox", { name: "Type your answer" });
    await speak(within(box.closest("div.space-y-2") as HTMLElement).getByRole("button", { name: VOICE_COPY.speak }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Type your answer" })).toHaveValue("machine wash cold, no bleach"));
    fireEvent.click(screen.getByRole("button", { name: "Use this answer" }));
    expect(await screen.findByText("Wash care: Machine wash?")).toBeInTheDocument();
    expect(reads()[0].body).toMatchObject({ text: "machine wash cold, no bleach", factKey: "careInstructions" });
  });

  it("the numbers heard are not used in a card's box (D6)", async () => {
    await open();
    const box = screen.getByRole("textbox", { name: "Type your answer" });
    await speak(within(box.closest("div.space-y-2") as HTMLElement).getByRole("button", { name: VOICE_COPY.speak }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Type your answer" })).toHaveValue("machine wash cold, no bleach"));
    expect(screen.queryByText(VOICE_COPY.heardTitle)).toBeNull();
  });
});

describe("a blocked microphone in the chat opens the sheet (A8)", () => {
  it("shows how to allow it and Type instead closes it, with typing untouched (A8)", async () => {
    microphone.next = blocked;
    renderChat();
    await screen.findByRole("textbox", { name: "Message" });
    await act(async () => void fireEvent.click(mics()[0]));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText(VOICE_COPY.allowTitle)).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: VOICE_COPY.typeInstead }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "typed" } });
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("typed");
  });
});
