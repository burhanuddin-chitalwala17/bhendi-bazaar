/**
 * What inbox-core U5 put off (its Q26), built later (Q28): photos and videos inline, and the
 * Instagram comment actions (Hide, Unhide, Public reply or Private DM, Answered by DM).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// The library's own grid is media-library's; here only what a pick hands the box matters.
vi.mock("@/components/product/media-library-picker", () => ({
  MediaLibraryPicker: ({ open, onPick }: { open: boolean; onPick: (asset: { id: string; ref: string; kind: string }) => void }) =>
    open ? <button type="button" onClick={() => onPick({ id: "a1", ref: "https://media.example.invalid/p.jpg", kind: "IMAGE" })}>pick a1</button> : null,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/org/o1/inbox", useParams: () => ({ conversationId: "c1" }) }));

import { MessageBubble } from "@/components/inbox/message-bubble";
import { ThreadView } from "@/components/inbox/thread-view";
import { replyApiClient } from "@/components/inbox/replyApiClient";
import { DetailsSheet } from "@/components/inbox/details-sheet";
import { InboxList } from "@/components/inbox/inbox-list";
import { ListPane } from "@/components/inbox/list-pane";
import { ThreadPaneMark, ThreadPaneProvider } from "@/components/inbox/thread-pane";
import { inboxApiClient } from "@/components/inbox/inboxApiClient";
import type { ConversationRowDTO, MessageDTO, ThreadDTO } from "@server/inbox/inbox-view.types";

const NOW = new Date().toISOString();
const message = (over: Partial<MessageDTO> = {}): MessageDTO => ({
  id: "m1",
  direction: "IN",
  author: "PERSON",
  memberId: null,
  kind: "TEXT",
  label: null,
  body: "Hello",
  location: null,
  hasAttachment: false,
  refersTo: null,
  hidden: false,
  state: null,
  errorCode: null,
  sendAfter: null,
  sentAt: NOW,
  changeSeq: "1",
  ...over,
});
const bubble = (m: MessageDTO) =>
  render(
    <ul>
      <MessageBubble orgId="o1" platform="whatsapp" message={m} names={{}} onUndo={vi.fn()} onRetry={vi.fn()} />
    </ul>,
  );

describe("photos and videos show in the thread (inbox-whatsapp ux journey 6)", () => {
  it("a photo shows inline from the media route, with its caption, and opens full size", () => {
    bubble(message({ kind: "IMAGE", hasAttachment: true, body: "This one" }));
    const photo = screen.getByRole("img", { name: "Photo" });
    expect(photo.getAttribute("src")).toBe("/api/org/o1/inbox/messages/m1/media");
    expect(photo.getAttribute("loading")).toBe("lazy");
    expect(photo.closest("a")?.getAttribute("href")).toBe("/api/org/o1/inbox/messages/m1/media");
    expect(screen.getByText("This one")).toBeTruthy();
  });

  it("a video plays in the thread, loading nothing until asked", () => {
    const { container } = bubble(message({ kind: "VIDEO", hasAttachment: true, body: null }));
    const video = container.querySelector("video");
    expect(video?.getAttribute("src")).toBe("/api/org/o1/inbox/messages/m1/media");
    expect(video?.getAttribute("preload")).toBe("none");
  });

  it("a photo whose file did not reach us is named, not drawn", () => {
    bubble(message({ kind: "IMAGE", hasAttachment: false, body: null }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Photo")).toBeTruthy();
  });

  it("a document stays a link to open", () => {
    const { container } = bubble(message({ kind: "DOCUMENT", hasAttachment: true, body: null }));
    expect(screen.getByRole("link", { name: "Document" })).toBeTruthy();
    expect(container.querySelector("img, video")).toBeNull();
  });
});

const row = (over: Partial<ConversationRowDTO> = {}): ConversationRowDTO => ({
  id: "c1",
  platform: "instagram",
  kind: "COMMENT",
  personName: "Ayesha Khan",
  personHandle: "ayesha",
  personPhone: null,
  postRef: "p1",
  lastMessageAt: NOW,
  lastMessageKind: "TEXT",
  preview: "Price?",
  unread: false,
  needsYou: false,
  needsYouReason: null,
  autoAnswered: false,
  changeSeq: "1",
  ...over,
});
const commentThread = (over: Partial<ThreadDTO["conversation"]> = {}, messages: MessageDTO[] = [message({ body: "Price?" })]) => ({
  conversation: {
    ...row(),
    reply: { state: "open" as const, closesAt: null, freeEndedAt: null },
    lastInboundAt: NOW,
    actions: ["hide_comment", "unhide_comment", "private_reply"] as ThreadDTO["conversation"]["actions"],
    privateReply: { sentAt: null, conversationId: null, closesAt: new Date(Date.now() + 86_400_000).toISOString() },
    ...over,
  },
  messages,
  older: null,
  after: "1",
  messagesAfter: "1",
});
const view = (initial: ReturnType<typeof commentThread>) =>
  render(<ThreadView orgId="o1" memberId="u1" initial={initial} names={{}} share={null} requests={[]} details={{ products: [], orders: [], consent: null }} header={<h1>Ayesha</h1>} />);

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe("hiding a comment on Instagram (inbox-instagram ux journey 4)", () => {
  it("a buyer's comment offers Hide on Instagram; once Instagram says done it greys with Unhide", async () => {
    const hide = vi.spyOn(replyApiClient, "setCommentHidden").mockResolvedValue({ comment: { id: "m1", hidden: true } });
    view(commentThread());
    fireEvent.click(screen.getByRole("button", { name: "Hide on Instagram" }));
    expect(hide).toHaveBeenCalledWith("o1", "c1", "m1", true);
    await waitFor(() => expect(screen.getByText("Hidden on Instagram")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Unhide" })).toBeTruthy();
  });

  it("Unhide asks Instagram to show it again", async () => {
    const unhide = vi.spyOn(replyApiClient, "setCommentHidden").mockResolvedValue({ comment: { id: "m1", hidden: false } });
    view(commentThread({}, [message({ body: "Rude", hidden: true })]));
    fireEvent.click(screen.getByRole("button", { name: "Unhide" }));
    expect(unhide).toHaveBeenCalledWith("o1", "c1", "m1", false);
    await waitFor(() => expect(screen.getByRole("button", { name: "Hide on Instagram" })).toBeTruthy());
  });

  it("is offered only on a person's comment in a thread whose platform declares it", () => {
    view(commentThread({ actions: [] }));
    expect(screen.queryByRole("button", { name: "Hide on Instagram" })).toBeNull();
  });

  it("a DM has no Hide, and the shop's own reply has none either", () => {
    view(commentThread({ kind: "DM", privateReply: null }, [message(), message({ id: "m2", direction: "OUT", author: "MEMBER", memberId: "u1", state: "SENT", body: "Hi" })]));
    expect(screen.queryByRole("button", { name: "Hide on Instagram" })).toBeNull();
  });
});

describe("answering a comment in public or by one DM (inbox-instagram ux journeys 2, 3)", () => {
  it("Public reply is chosen first, says everyone can see it, and offers no picture (Instagram refuses one)", () => {
    view(commentThread());
    expect(screen.queryByRole("button", { name: "Add a picture" })).toBeNull();
    expect(screen.getByRole("button", { name: "Public reply" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Everyone can see this reply")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Reply$/ })).toBeTruthy();
  });

  it("Private DM sends one DM, then the comment shows Answered by DM linking to it", async () => {
    const send = vi.spyOn(replyApiClient, "privateReply").mockResolvedValue({
      reply: { message: { id: "d1", state: "QUEUED", sendAfter: null } as never, conversationId: "dm1" },
    });
    view(commentThread());
    fireEvent.click(screen.getByRole("button", { name: "Private DM" }));
    expect(screen.getByText("Sends one DM to @ayesha. Instagram allows one per comment.")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Your DM" }), { target: { value: "Sent you the price" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Send DM/ }));
    });
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0][2]).toMatchObject({ text: "Sent you the price" });
    const link = await screen.findByRole("link", { name: /Answered by DM/ });
    expect(link.getAttribute("href")).toBe("/org/o1/inbox/dm1");
  });

  it("once a DM went, Private DM explains instead of offering another", () => {
    view(commentThread({ privateReply: { sentAt: NOW, conversationId: "dm1", closesAt: null } }));
    fireEvent.click(screen.getByRole("button", { name: "Private DM" }));
    expect(screen.getByText("You've already sent a DM for this comment.")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Your DM" })).toBeNull();
    expect(screen.getByRole("link", { name: /Answered by DM/ }).getAttribute("href")).toBe("/org/o1/inbox/dm1");
  });

  it("after seven days Private DM says private replies have closed", () => {
    view(commentThread({ privateReply: { sentAt: null, conversationId: null, closesAt: new Date(Date.now() - 1000).toISOString() } }));
    fireEvent.click(screen.getByRole("button", { name: "Private DM" }));
    expect(screen.getByText("Private replies close 7 days after a comment.")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Your DM" })).toBeNull();
  });

  it("a thread whose platform has no private reply shows no switch", () => {
    view(commentThread({ actions: [] }));
    expect(screen.queryByRole("button", { name: "Private DM" })).toBeNull();
  });
});

describe("a picture from the library in a reply (inbox-core ux 'The reply box')", () => {
  const dm = (over: Partial<ThreadDTO["conversation"]> = {}) => commentThread({ kind: "DM", actions: [], privateReply: null, ...over });

  it("📷 opens the library; the picked picture goes with the reply, words or none", async () => {
    const send = vi.spyOn(replyApiClient, "send").mockResolvedValue({ message: { id: "r1", state: "HELD", sendAfter: new Date(Date.now() + 7000).toISOString() } });
    view(dm());
    fireEvent.click(screen.getByRole("button", { name: "Add a picture" }));
    fireEvent.click(screen.getByRole("button", { name: "pick a1" }));
    expect(screen.getByRole("button", { name: "Remove the picture" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Send$/ }));
    });
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0][2]).toMatchObject({ text: "", mediaId: "a1" });
    // The box is empty again once it went.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove the picture" })).toBeNull());
  });

  it("Remove takes the picture out before Send", () => {
    view(dm());
    fireEvent.click(screen.getByRole("button", { name: "Add a picture" }));
    fireEvent.click(screen.getByRole("button", { name: "pick a1" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove the picture" }));
    expect(screen.queryByRole("button", { name: "Remove the picture" })).toBeNull();
  });

  it("Undo puts the picture back in the box with the words", async () => {
    vi.spyOn(replyApiClient, "send").mockResolvedValue({ message: { id: "r1", state: "HELD", sendAfter: new Date(Date.now() + 7000).toISOString() } });
    vi.spyOn(replyApiClient, "undo").mockResolvedValue({ reply: { text: "This one", mediaId: "a1" } });
    view(dm());
    fireEvent.click(screen.getByRole("button", { name: "Add a picture" }));
    fireEvent.click(screen.getByRole("button", { name: "pick a1" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Your reply" }), { target: { value: "This one" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Send$/ }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove the picture" })).toBeTruthy());
    expect((screen.getByRole("textbox", { name: "Your reply" }) as HTMLTextAreaElement).value).toBe("This one");
  });

  it("a box that only takes a template offers no picture", () => {
    view(dm({ platform: "whatsapp", reply: { state: "template_only", closesAt: null, freeEndedAt: NOW } }));
    expect(screen.queryByRole("button", { name: "Add a picture" })).toBeNull();
  });
});

describe("the details panel's products and orders (inbox-core ux 'Details panel')", () => {
  const open = (details: Parameters<typeof DetailsSheet>[0]["details"]) => {
    render(<DetailsSheet orgId="o1" conversation={row({ kind: "DM", platform: "whatsapp", personPhone: "+919800000001" })} details={details} />);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
  };

  it("lists the products the chat is about and the buyer's recent orders, each linking to the shop's page", () => {
    open({
      products: [
        { id: "p1", name: "Blue kurta", archived: false },
        { id: "p2", name: "Old abaya", archived: true },
      ],
      orders: [
        { id: "o9", code: "BB-7KQ2", placedAt: NOW, status: "delivered", fromLink: false },
        { id: "o8", code: "BB-3MZ1", placedAt: NOW, status: "delivered", fromLink: true },
      ],
      consent: null,
    });
    expect(screen.getByRole("link", { name: "Blue kurta" }).getAttribute("href")).toBe("/org/o1/products/p1");
    expect(screen.getByText("Archived")).toBeTruthy();
    expect(screen.getByRole("link", { name: /BB-7KQ2/ }).getAttribute("href")).toBe("/org/o1/orders/o9");
    expect(screen.getAllByText("Delivered")).toHaveLength(2);
    // Only the order a link alone ties to the chat says so: a forwarded link may be someone else's (Q31).
    expect(screen.getAllByText("Paid from your link")).toHaveLength(1);
  });

  it("says when there is nothing to list", () => {
    open({ products: [], orders: [], consent: null });
    expect(screen.getByText("No product named in this chat yet.")).toBeTruthy();
    expect(screen.getByText("No orders from this number or your links yet.")).toBeTruthy();
  });

  it("says whether a WhatsApp buyer agreed to offers, in consent-core's words, and nothing where consent decides nothing (Q30)", () => {
    open({ products: [], orders: [], consent: { state: "OPTED_IN", since: "2026-11-22T06:00:00.000Z" } });
    expect(screen.getByText("Agreed to offers · 22 Nov")).toBeTruthy();
    cleanup();
    open({ products: [], orders: [], consent: { state: "STOPPED", since: "2026-11-24T18:42:00.000Z" } });
    expect(screen.getByText("Asked to stop on 25 Nov. Only they can opt back in.")).toBeTruthy();
    cleanup();
    open({ products: [], orders: [], consent: { state: null, since: null } });
    expect(screen.getByText("Hasn't agreed to offers. You can reply when they message you.")).toBeTruthy();
    cleanup();
    open({ products: [], orders: [], consent: null });
    expect(screen.queryByText(/agreed to offers|Asked to stop/)).toBeNull();
  });

  it("a chat without a number lists its links' orders, and says where they come from when there are none (Q31)", () => {
    render(<DetailsSheet orgId="o1" conversation={row({ kind: "DM" })} details={{ products: [], orders: [], consent: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByText("Orders from checkout links you send in this chat show here.")).toBeTruthy();
    cleanup();
    render(<DetailsSheet orgId="o1" conversation={row({ kind: "DM" })} details={{ products: [], orders: [{ id: "o7", code: "BB-9PL4", placedAt: NOW, status: "confirmed", fromLink: true }], consent: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByRole("link", { name: /BB-9PL4/ }).getAttribute("href")).toBe("/org/o1/orders/o7");
    expect(screen.getByText("Paid from your link")).toBeTruthy();
  });
});

describe("the first-use line names the account (inbox-core ux 'First use, connected')", () => {
  const empty = { rows: [], next: null, after: "0", notes: [] };
  it("says @handle where the platform gives one", () => {
    render(<InboxList orgId="o1" platform="instagram" filter={undefined} handle="niqab.boutique" initial={empty} />);
    expect(screen.getByText("When someone messages @niqab.boutique, it appears here. Only you and your team see these chats.")).toBeTruthy();
  });

  it("names the platform where there is no handle", () => {
    render(<InboxList orgId="o1" platform="whatsapp" filter={undefined} handle={null} initial={empty} />);
    expect(screen.getByText("When someone messages you on WhatsApp, it appears here. Only you and your team see these chats.")).toBeTruthy();
  });
});

describe("side by side from lg: and xl: (inbox-core ux Screens, 'Phone / tablet / desktop')", () => {
  const widths = (desktop: boolean) =>
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: desktop && query === "(min-width: 1024px)", addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  afterEach(() => vi.unstubAllGlobals());

  // The list lives in the threads' layout; the open thread's page names its tab (Q28).
  const pane = () => (
    <ThreadPaneProvider>
      <ListPane orgId="o1" />
      <ThreadPaneMark platform="instagram" />
    </ThreadPaneProvider>
  );

  it("on a desktop the thread page shows the tab's list beside it, the open chat marked", async () => {
    widths(true);
    const list = vi.spyOn(inboxApiClient, "list").mockResolvedValue({ rows: [row({ id: "c1" }), row({ id: "c2", personName: "Bilal" })], next: null, after: "1", notes: [] });
    vi.spyOn(inboxApiClient, "changes").mockResolvedValue(null);
    render(pane());
    expect(list).toHaveBeenCalledWith("o1", { platform: "instagram" });
    const open = await screen.findByRole("link", { current: "page" });
    expect(open.getAttribute("href")).toBe("/org/o1/inbox/c1");
    expect(screen.getByRole("link", { name: /Bilal/ }).getAttribute("aria-current")).toBeNull();
  });

  it("on a phone it asks for nothing and draws nothing: the list is its own page", () => {
    widths(false);
    const list = vi.spyOn(inboxApiClient, "list");
    const { container } = render(pane());
    expect(list).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe("");
  });

  it("the details sit in a third pane from xl:, the ⓘ sheet below it", () => {
    view(commentThread({ kind: "DM", actions: [], privateReply: null }));
    const pane = screen.getByRole("complementary", { name: "Details" });
    expect(pane.className).toContain("hidden");
    expect(pane.className).toContain("xl:block");
    expect(screen.getByRole("button", { name: "Details" }).parentElement?.className).toContain("xl:hidden");
  });
});
